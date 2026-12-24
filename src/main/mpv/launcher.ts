import { spawn } from 'node:child_process'

export interface MpvProcessHandle {
  onExit(listener: () => void): void
}

export function buildMpvArgs(
  userArgs: readonly string[],
  extraArgs: readonly string[],
  playlistPath: string,
  startIndex: number,
): string[] {
  return [
    ...userArgs,
    ...extraArgs,
    '--{',
    `--playlist=${playlistPath}`,
    '--load-unsafe-playlists',
    '--}',
    `--playlist-start=${startIndex}`,
  ]
}

export function launchMpv(executable: string, args: readonly string[]): Promise<MpvProcessHandle> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [...args], {
      detached: true,
      stdio: 'ignore',
      shell: false,
    })

    const onSpawn = (): void => {
      child.off('error', onError)
      child.unref()
      resolve({
        onExit: (listener) => {
          child.once('exit', listener)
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
