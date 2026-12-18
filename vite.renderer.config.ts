import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyProductionCsp } from './src/shared/constants/csp.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const productionCspPlugin = (): Plugin => ({
  name: 'rivet-production-csp',
  apply: 'build',
  transformIndexHtml(html) {
    return applyProductionCsp(html)
  },
})

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler', {}]],
      },
    }),
    tailwindcss(),
    productionCspPlugin(),
  ],
  build: {
    outDir: path.resolve(__dirname, '.vite/renderer/main_window'),
    emptyOutDir: true,
    rollupOptions: {
      external: ['electron'],
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-dom/') || id.includes('node_modules/react/')) {
            return 'vendor-react'
          }
          if (id.includes('node_modules/i18next/') || id.includes('node_modules/react-i18next/')) {
            return 'vendor-i18n'
          }
          if (
            id.includes('node_modules/zustand/') ||
            id.includes('node_modules/clsx/') ||
            id.includes('node_modules/tailwind-merge/')
          ) {
            return 'vendor-utils'
          }
        },
      },
    },
  },
  resolve: {
    tsconfigPaths: true,
  },
})
