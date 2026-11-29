import type { MiddlewareHandler } from "hono"

// Sonner appends an empty inline <style> element, then fills it with its stylesheet.
// These are the hashes of the empty text and of that stylesheet.
export const SONNER_STYLE_HASHES = [
  "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='",
  "'sha256-StEaX+se6YS7pqjzrzMIA0KaX9zF/8zAhvQXZAe5epY='",
]

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  `style-src 'self' ${SONNER_STYLE_HASHES.join(" ")}`,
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
