import { spawn } from 'node:child_process'

export interface PlayerProcessExit {
  exitCode: number | null
  signal: NodeJS.Signals | null
}

export interface PlayerProcessHandle {
  onOutput(listener: (chunk: string) => void): void
  onExit(listener: (exit: PlayerProcessExit) => void): void
}

export function launchPlayer(
  executable: string,
  args: readonly string[],
): Promise<PlayerProcessHandle> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [...args], {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    })

    const pendingChunks: string[] = []
    const outputListeners = new Set<(chunk: string) => void>()
    const exitListeners: ((exit: PlayerProcessExit) => void)[] = []
    let exitInfo: PlayerProcessExit | undefined

    const emitOutput = (chunk: string): void => {
      if (chunk.length === 0) return
      if (outputListeners.size === 0) {
        pendingChunks.push(chunk)
        return
      }
      for (const listener of outputListeners) listener(chunk)
    }

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', emitOutput)
    child.stderr?.on('data', emitOutput)
    child.stdout?.on('error', () => undefined)
    child.stderr?.on('error', () => undefined)
    child.once('close', (code, signal) => {
      exitInfo = { exitCode: code, signal }
      for (const listener of exitListeners) listener(exitInfo)
    })

    const onSpawn = (): void => {
      child.off('error', onError)
      child.unref()
      resolve({
        onOutput: (listener) => {
          for (const chunk of pendingChunks) listener(chunk)
          pendingChunks.length = 0
          outputListeners.add(listener)
        },
        onExit: (listener) => {
          if (exitInfo !== undefined) {
            const info = exitInfo
            queueMicrotask(() => listener(info))
            return
          }
          exitListeners.push(listener)
        },
      })
    }

    const onError = (error: Error): void => {
      child.off('spawn', onSpawn)
      reject(error)
    }

    child.once('spawn', onSpawn)
    child.once('error', onError)
  })
}
