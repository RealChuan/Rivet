/** 生产页面 CSP：不允许内联脚本与 eval；样式仍需 unsafe-inline 以支持 React 的行内 style。 */
export const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: rivet-image:",
  "font-src 'self'",
  "connect-src 'self' rivet-image:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

/** 开发页面 CSP：Vite HMR 与 React Refresh 需要内联脚本与 eval。 */
export const DEVELOPMENT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: rivet-image:",
  "font-src 'self'",
  "connect-src 'self' ws://localhost:* rivet-image:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

export function rendererCsp(isDev: boolean): string {
  return isDev ? DEVELOPMENT_CSP : PRODUCTION_CSP
}

const CSP_META_PATTERN = /<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/

/** 构建产物把 index.html 里的开发态 CSP meta 换成生产策略。 */
export function applyProductionCsp(html: string): string {
  return html.replace(
    CSP_META_PATTERN,
    `<meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`,
  )
}
