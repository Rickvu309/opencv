import { createHmac, timingSafeEqual } from "node:crypto"
import { Hono } from "hono"
import { z } from "zod"

/**
 * A stand-in for Google on previews and lanes, because Google allows no wildcard redirect URIs.
 * It asks for an email and a name, then hands back a signed code that carries them.
 */
export const MOCK_PROVIDER_ID = "mock-google"

const CODE_TTL_MS = 120_000

const Profile = z.object({
  sub: z.string(),
  email: z.email(),
  name: z.string(),
  exp: z.number(),
})
export type MockProfile = z.infer<typeof Profile>

function sign(secret: string, payload: string): string {
  return createHmac("sha256", `${secret}:mock-oidc`).update(payload).digest("base64url")
}

export function mockCode(secret: string, email: string, name: string, now = Date.now()): string {
  const profile: MockProfile = { sub: `mock:${email}`, email, name, exp: now + CODE_TTL_MS }
  const payload = Buffer.from(JSON.stringify(profile)).toString("base64url")
  return `${payload}.${sign(secret, payload)}`
}

export function readMockCode(secret: string, code: string, now = Date.now()): MockProfile | null {
  const [payload, mac] = code.split(".")
  if (!payload || !mac) return null
  const expected = Buffer.from(sign(secret, payload))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  const parsed = Profile.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString()))
  if (!parsed.success || parsed.data.exp < now) return null
  return parsed.data
}

const escape = (text: string) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)

export function mockOidcRoutes(options: { secret: string; appUrl: string }): Hono {
  const routes = new Hono()
  const callbackPrefix = `${options.appUrl}/api/auth/callback/${MOCK_PROVIDER_ID}`

  routes.get("/authorize", (c) => {
    const redirectUri = c.req.query("redirect_uri") ?? ""
    if (!redirectUri.startsWith(callbackPrefix)) return c.text("unknown redirect_uri", 400)
    const hint = c.req.query("login_hint") ?? ""
    const hidden = (name: string, value: string) =>
      `<input type="hidden" name="${name}" value="${escape(value)}">`
    return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Mock Google</title></head>
<body><main><h1>Mock Google</h1><p>Preview builds log in here instead of Google.</p>
<form method="get" action="/api/dev/oidc/approve">
${hidden("redirect_uri", redirectUri)}${hidden("state", c.req.query("state") ?? "")}
<p><label>Email <input name="email" type="email" required value="${escape(hint)}"></label></p>
<p><label>Name <input name="name" value=""></label></p>
<p><button type="submit">Continue</button></p>
</form></main></body></html>`)
  })

  routes.get("/approve", (c) => {
    const redirectUri = c.req.query("redirect_uri") ?? ""
    const email = z.email().safeParse(c.req.query("email")?.trim().toLowerCase())
    if (!redirectUri.startsWith(callbackPrefix) || !email.success) return c.text("bad request", 400)
    const target = new URL(redirectUri)
    target.searchParams.set("code", mockCode(options.secret, email.data, c.req.query("name") ?? ""))
    target.searchParams.set("state", c.req.query("state") ?? "")
    return c.redirect(target.toString(), 302)
  })

  return routes
}
