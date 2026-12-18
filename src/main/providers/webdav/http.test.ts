import type { Dispatcher } from 'undici'
import http from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import {
  createDispatcher,
  MAX_ERROR_BODY_BYTES,
  MAX_SERVER_MESSAGE_LENGTH,
  readLimitedResponseText,
  WebdavHttpClient,
} from './http.js'

function basic(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`
}

async function startServer(
  handler: http.RequestListener,
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = http.createServer(handler)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('server address unavailable')

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
  }
}

describe('WebdavHttpClient', () => {
  it('默认发送 Basic 认证并返回 207', async () => {
    let authorization: string | undefined
    const server = await startServer((request, response) => {
      authorization = request.headers.authorization
      response.writeHead(207, { 'content-type': 'application/xml' })
      response.end('<multistatus/>')
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      const result = await client.request('PROPFIND', '/dav')
      expect(result.status).toBe(207)
      expect(result.headers['content-type']).toBe('application/xml')
      expect(authorization).toBe(basic('user', 'pass'))
      expect(await result.text()).toContain('multistatus')
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('401 Digest challenge 后只重试一次并使用 Digest', async () => {
    let count = 0
    let secondAuthorization: string | undefined
    const server = await startServer((request, response) => {
      count++
      if (count === 1) {
        response.writeHead(401, {
          'www-authenticate': 'Digest realm="test", nonce="abc", qop="auth", algorithm=MD5',
        })
        response.end()
        return
      }
      secondAuthorization = request.headers.authorization
      response.writeHead(207)
      response.end('<multistatus/>')
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      const result = await client.request('PROPFIND', '/dav')
      expect(result.status).toBe(207)
      expect(count).toBe(2)
      expect(secondAuthorization).toContain('Digest username="user"')
      expect(secondAuthorization).toContain('uri="/dav"')
      expect(secondAuthorization).toContain('response="')
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('Digest 的 uri 与请求行使用同一份编码路径', async () => {
    let count = 0
    let seenUrl: string | undefined
    let seenUri: string | undefined
    const server = await startServer((request, response) => {
      count++
      if (count === 1) {
        response.writeHead(401, {
          'www-authenticate': 'Digest realm="test", nonce="abc", qop="auth", algorithm=MD5',
        })
        response.end()
        return
      }

      seenUrl = request.url
      seenUri = /uri="([^"]*)"/.exec(request.headers.authorization ?? '')?.[1]
      // 服务端按请求行里的 request-target 计算摘要；uri 不一致时必须继续拒绝。
      if (seenUri !== seenUrl) {
        response.writeHead(401)
        response.end()
        return
      }

      response.writeHead(207)
      response.end('<multistatus/>')
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      const result = await client.request('PROPFIND', '/dav/中文 文件#1.txt')
      expect(result.status).toBe(207)
      expect(seenUri).toBe('/dav/%E4%B8%AD%E6%96%87%20%E6%96%87%E4%BB%B6%231.txt')
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('Destination 相对路径补成绝对 URL', async () => {
    let destination: string | undefined
    const server = await startServer((request, response) => {
      const header = request.headers.destination
      destination = Array.isArray(header) ? header.join(', ') : header
      response.writeHead(201)
      response.end()
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      await client.request('MOVE', '/dav/a.txt', {
        headers: { destination: '/dav/b%20c.txt', overwrite: 'T' },
      })
      expect(destination).toBe(`${server.baseUrl}/dav/b%20c.txt`)
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('301 跟随 Location 并保留原方法与请求体', async () => {
    const seen: { method: string | undefined; url: string | undefined }[] = []
    let count = 0
    const server = await startServer((request, response) => {
      count += 1
      if (count === 1) {
        response.writeHead(301, { location: '/dav/sub/' })
        response.end()
        return
      }

      seen.push({ method: request.method, url: request.url })
      response.writeHead(207)
      response.end('<multistatus/>')
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      const result = await client.request('PROPFIND', '/dav/sub', {
        headers: { depth: '0' },
        body: '<propfind/>',
      })
      expect(result.status).toBe(207)
      expect(count).toBe(2)
      expect(seen).toEqual([{ method: 'PROPFIND', url: '/dav/sub/' }])
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('错误响应正文进入 message 与 detail.serverMessage', async () => {
    const server = await startServer((_request, response) => {
      response.writeHead(405, { 'content-type': 'text/html' })
      response.end('<html><body>Method\nNot Allowed</body></html>')
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      const request = client.request('MKCOL', '/dav')
      await expect(request).rejects.toMatchObject({
        code: 'NOT_SUPPORTED',
        detail: { serverMessage: 'Method Not Allowed' },
      })
      await expect(request).rejects.toThrow(/Method Not Allowed/)
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('404 映射为 NOT_FOUND', async () => {
    const server = await startServer((_request, response) => {
      response.writeHead(404)
      response.end()
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      await expect(client.request('GET', '/missing')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('过大的错误正文被截断，控制字符在进入日志前清除', async () => {
    const noisyBody = `<html><body>${'x'.repeat(2048)}\u0000\u0007\u001b</body></html>`
    const server = await startServer((_request, response) => {
      response.writeHead(500, { 'content-type': 'text/html' })
      response.end(noisyBody)
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      const request = client.request('GET', '/boom')
      await expect(request).rejects.toMatchObject({ code: 'CONN_FAILED' })
      const error = await request.catch((reason: unknown) => reason)
      const detail = (error as { detail?: { serverMessage?: string } }).detail
      const message = detail?.serverMessage ?? ''
      expect(message.length).toBeLessThanOrEqual(MAX_SERVER_MESSAGE_LENGTH + 1)
      expect(message.endsWith('…')).toBe(true)
      expect(/\p{Cc}/u.test(message)).toBe(false)
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('成功响应的正文超过上限时拒绝读取', async () => {
    const server = await startServer((_request, response) => {
      response.writeHead(207)
      response.end('y'.repeat(MAX_ERROR_BODY_BYTES + 1))
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })

    try {
      const response = await client.request('PROPFIND', '/dav')
      await expect(response.text(MAX_ERROR_BODY_BYTES)).rejects.toMatchObject({
        code: 'CONN_FAILED',
      })
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('readLimitedResponseText 达到上限后停止读取并标记截断', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('abcdef'))
        controller.enqueue(new TextEncoder().encode('ghijkl'))
        controller.close()
      },
    })

    const result = await readLimitedResponseText(stream, 8)

    expect(result).toEqual({ text: 'abcdefgh', truncated: true })
  })

  it('signal 中止映射为 REQUEST_ABORTED', async () => {
    const server = await startServer((_request, response) => {
      setTimeout(() => {
        response.writeHead(207)
        response.end('<multistatus/>')
      }, 50)
    })
    const client = new WebdavHttpClient({
      baseUrl: server.baseUrl,
      username: 'user',
      password: 'pass',
      rejectUnauthorized: true,
    })
    const controller = new AbortController()
    const pending = client.request('PROPFIND', '/dav', { signal: controller.signal })
    const assertion = expect(pending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' })

    controller.abort()

    await assertion
    await client.close()
    await server.close()
  })

  it('createDispatcher 把 rejectUnauthorized 和 HTTP/1.1 传给工厂', () => {
    const dispatcher = { dispatch: vi.fn(), close: vi.fn() } as unknown as Dispatcher
    const factory = vi.fn(() => dispatcher)

    expect(createDispatcher(false, factory)).toBe(dispatcher)
    expect(factory).toHaveBeenCalledWith({
      connect: { rejectUnauthorized: false },
      allowH2: false,
    })
  })
})
