import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium, expect, test } from '@playwright/test'

function packagedExecutable(): string {
  const override = process.env.RIVET_E2E_EXECUTABLE
  if (override) return path.resolve(override)

  const dir = path.resolve('out', `Rivet-${process.platform}-${process.arch}`)
  const candidates =
    process.platform === 'win32'
      ? [path.join(dir, 'rivet.exe')]
      : process.platform === 'darwin'
        ? [
            path.join(dir, 'Rivet.app/Contents/MacOS/Rivet'),
            path.join(dir, 'Rivet.app/Contents/MacOS/rivet'),
          ]
        : [path.join(dir, 'rivet')]
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) {
    throw new Error(`未找到打包产物，请先运行 pnpm run build：${candidates.join(' / ')}`)
  }
  return found
}

async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return
  const exited = new Promise<void>((resolve) => {
    child.once('exit', () => resolve())
  })
  child.kill()
  await Promise.race([exited, new Promise<void>((resolve) => setTimeout(resolve, 3000))])
}

const DEVTOOLS_PATTERN = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//

test.describe.serial('packaged smoke', () => {
  test('打包产物启动并渲染连接页，生产 CSP 生效', async () => {
    const executable = packagedExecutable()
    const userDataDir = mkdtempSync(path.join(tmpdir(), 'rivet-e2e-packaged-'))
    let logs = ''
    const child = spawn(
      executable,
      [
        `--user-data-dir=${userDataDir}`,
        '--remote-debugging-port=0',
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    )
    const appendLog = (chunk: Buffer): void => {
      logs += chunk.toString()
    }
    child.stdout.on('data', appendLog)
    child.stderr.on('data', appendLog)

    try {
      await expect
        .poll(
          () => {
            if (child.exitCode !== null) {
              throw new Error(`打包产物提前退出（code=${child.exitCode}）：${logs.slice(-1000)}`)
            }
            return DEVTOOLS_PATTERN.test(logs)
          },
          { timeout: 30_000 },
        )
        .toBe(true)

      const port = DEVTOOLS_PATTERN.exec(logs)?.[1]
      if (!port) throw new Error(`未解析到 DevTools 端口：${logs.slice(-1000)}`)
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
      try {
        const pages = browser.contexts().flatMap((context) => context.pages())
        const page = pages[0]
        if (!page) throw new Error('打包产物未创建窗口')
        await expect(page.getByTestId('connection-page')).toBeVisible()

        const csp = await page
          .locator('meta[http-equiv="Content-Security-Policy"]')
          .getAttribute('content')
        expect(csp).toContain("script-src 'self'")
        expect(csp).not.toContain("'unsafe-eval'")
        expect(csp).not.toContain("script-src 'self' 'unsafe-inline'")
      } finally {
        await browser.close().catch(() => {})
      }
    } finally {
      await stopChild(child)
      rmSync(userDataDir, { recursive: true, force: true })
    }
  })
})
