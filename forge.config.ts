import { FusesPlugin } from '@electron-forge/plugin-fuses'
import { VitePlugin } from '@electron-forge/plugin-vite'
import { FuseV1Options, FuseVersion } from '@electron/fuses'
import type { ForgeConfig } from '@electron-forge/shared-types'

const config: ForgeConfig = {
  packagerConfig: {
    appId: 'com.rivet.app',
    name: 'Rivet',
    executableName: 'rivet',
    // 原生 .node 不能留在 asar 内。
    asar: { unpack: '**/*.node' },
    icon: 'assets/icon',
    // Forge 的 Vite 插件默认只拷 .vite；主进程外置依赖（ssh2/undici 等）
    // 必须随 node_modules 一起打包，具体生产依赖由 packager 的 pruner 过滤。
    ignore: (file: string) => {
      if (!file) return false
      if (file.startsWith('/node_modules/.ignored') || file.startsWith('/node_modules/.cache')) {
        return true
      }
      return !(
        file === '/package.json' ||
        file.startsWith('/.vite') ||
        file.startsWith('/node_modules')
      )
    },
    // 不在切片阶段单独签名，避免给 arm64 切片追加 _CodeSignature 导致 universal 合并失败。
    osxSign: true,
    // cpu-features 按架构生成不同 bin 路径需放行；其余原生模块字节相同且无法 lipo，整体保留。
    osxUniversal: {
      singleArchFiles: '**/node_modules/cpu-features/bin/**',
      x64ArchFiles: '**/node_modules/**/*.node',
    },
  },
  rebuildConfig: {},
  makers: [
    { name: '@electron-forge/maker-zip', platforms: ['win32', 'darwin', 'linux'], config: {} },
    {
      name: '@electron-forge/maker-deb',
      platforms: ['linux'],
      config: { options: { categories: ['Utility'] } },
    },
    { name: '@electron-forge/maker-dmg', platforms: ['darwin'], config: {} },
  ],
  plugins: [
    new VitePlugin({
      build: [
        { entry: 'src/main/app/main.ts', config: 'vite.main.config.ts' },
        { entry: 'src/preload/index.ts', config: 'vite.preload.config.ts' },
      ],
      renderer: [{ name: 'main_window', config: 'vite.renderer.config.ts' }],
    }),
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
}

export default config
