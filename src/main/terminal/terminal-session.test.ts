import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig } from '@shared/types/index.js'
import {
  TerminalSession,
  type Ssh2ShellClientPort,
  type Ssh2ShellStreamPort,
  type ShellCallback,
  type ShellOptions,
  type ShellWindow,
} from './terminal-session.js'

const config: ConnectionConfig = {
  id: 'conn-1',
  name: 'Test',
  protocol: 'sftp',
  host: 'example.com',
  port: 2222,
  username: 'alice',
}

const credentials: Credentials = { kind: 'password', username: 'alice', password: 'secret' }

/** 终端建立后不会再收到这些事件，只需满足端口接口。 */
const shellStream: Ssh2ShellStreamPort = {
  on: vi.fn(),
  write: vi.fn(),
  setWindow: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  close: vi.fn(),
}

/** 用真实 EventEmitter 复刻 ssh2：无 error 监听器时抛出。 */
class FakeClient extends EventEmitter implements Ssh2ShellClientPort {
  readonly stream = shellStream
  readonly end = vi.fn()
  readonly connect = vi.fn((_options: Record<string, unknown>): void => {
    queueMicrotask(() => this.emit('ready'))
  })
  readonly shell = vi.fn(
    (_window: ShellWindow, _options: ShellOptions, callback: ShellCallback): void => {
      queueMicrotask(() => callback(undefined, this.stream))
    },
  )
}

describe('TerminalSession', () => {
  it('连接建立后的传输层错误不会成为未捕获异常，并把终端按错误结束', async () => {
    const client = new FakeClient()
    const onExit = vi.fn()
    const session = new TerminalSession('terminal-1', config, credentials, {
      createClient: () => client,
      onData: vi.fn(),
      onExit,
    })

    await session.open({ cols: 80, rows: 24 })

    expect(() => client.emit('error', new Error('read ECONNRESET'))).not.toThrow()
    expect(onExit).toHaveBeenCalledWith(
      expect.objectContaining({ terminalId: 'terminal-1', reason: 'error' }),
    )
  })
})
