/** Vite 在构建期注入的环境变量；主进程构建同样能读到 `.env` 里的 `VITE_` 前缀项。 */
interface ImportMetaEnv {
  readonly VITE_SENTRY_DSN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
