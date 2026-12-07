import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Windows 上 pnpm 的 .bin shim 会经 sh 转发并被 tinyexec 解析成错误路径，直接指向 tsc 的 JS 入口。
const checker = fileURLToPath(import.meta.resolve('typescript/bin/tsc'))

export default defineConfig({
  test: {
    include: [],
    environment: 'node',
    typecheck: {
      checker,
      include: ['src/**/*.test-d.ts'],
      tsconfig: './tsconfig.main.json',
    },
  },
  resolve: { tsconfigPaths: true },
})
