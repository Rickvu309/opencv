import type { MiddlewareHandler } from "hono"

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ")

// Vite's dev client injects an inline preamble and talks over a websocket.
const DEV_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' ws: http:",
  "frame-ancestors 'none'",
].join("; ")

export function securityHeaders(options: { dev: boolean }): MiddlewareHandler {
  const csp = options.dev ? DEV_CSP : CSP
  return async (c, next) => {
    await next()
    c.res.headers.set("content-security-policy", csp)
    c.res.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains")
    c.res.headers.set("x-content-type-options", "nosniff")
  }
}
