import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { emailOTP, genericOAuth } from "better-auth/plugins"
import { and, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm"
import { Hono } from "hono"
import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import { z } from "zod"
import { UserId } from "../domain/ids.ts"
import { DEFAULT_START_PAGE, safeNext, startPath } from "../domain/routes.ts"
import { toNfc } from "../domain/text.ts"
import { DEFAULT_ZONE } from "../domain/time.ts"
import type { Db } from "./db/client.ts"
import { account, loginSends, session, user, verification } from "./db/schema/account.ts"
import { userClock } from "./db/schema/core.ts"
import { type Mailer, loginCodeMail, mailLocale } from "./mail.ts"
import { MOCK_PROVIDER_ID, mockOidcRoutes, readMockCode } from "./mock-oidc.ts"
import { VERIFY_RATE, slidingWindow } from "./rate-limit.ts"

export const CODE_TTL_S = 300
export const CODE_ATTEMPTS = 3
/** Between two sends to one address, so the resend countdown has a value to read. */
export const RESEND_COOLDOWN_MS = 15_000
export const SENDS_PER_ADDRESS = 3
export const ADDRESS_WINDOW_MS = 60_000
/** High enough for a class logging in for the first time behind one campus or carrier NAT. */
export const SENDS_PER_IP = 60
export const IP_WINDOW_MS = 3_600_000

const BROWSER_COOKIE = "opencv.login_browser"
const DEV_SECRET = "opencv-local-dev-secret-not-for-production-use"
const GOOGLE_PROVIDERS = ["google", MOCK_PROVIDER_ID]

/** The Better Auth routes the product calls. Every other one answers 404. */
const BETTER_AUTH_ROUTES: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ["POST", /^\/sign-in\/social$/],
  ["GET", /^\/callback\/[a-z0-9-]+$/],
  ["POST", /^\/callback\/[a-z0-9-]+$/],
  ["GET", /^\/error$/],
  ["POST", /^\/sign-out$/],
]

export type AuthConfig = {
  db: Db
  mailer: Mailer
  appUrl: string
  secret?: string
  google?: { clientId: string; clientSecret: string }
  mockOidc?: boolean
  /** Mount /api/dev/*. Only local and preview servers do. */
  devRoutes?: boolean
  /** Which proxy header carries the client address. Unset, only the socket address counts. */
  trustProxy?: TrustProxy
  now?: () => Date
}

export type TrustProxy = "cloudflare" | "railway"

export type GoogleProvider = "google" | typeof MOCK_PROVIDER_ID | null

export type BetterAuth = ReturnType<typeof makeBetterAuth>

function makeBetterAuth(config: AuthConfig, secret: string) {
  const plugins = [
    emailOTP({
      otpLength: 6,
      expiresIn: CODE_TTL_S,
      allowedAttempts: CODE_ATTEMPTS,
      // /api/login/code mails its own per-browser codes. Better Auth only mints the session.
      sendVerificationOTP: async () => {
        throw new Error("code mail goes only through /api/login/code")
      },
    }),
    ...(config.mockOidc
      ? [
          genericOAuth({
            config: [
              {
                providerId: MOCK_PROVIDER_ID,
                clientId: "opencv-preview",
                clientSecret: "mock",
                authorizationUrl: `${config.appUrl}/api/dev/oidc/authorize`,
                scopes: ["openid", "email", "profile"],
                pkce: false,
                getToken: async ({ code }) => ({ accessToken: code, tokenType: "Bearer" }),
                getUserInfo: async (tokens) => {
                  const profile = tokens.accessToken
                    ? readMockCode(secret, tokens.accessToken)
                    : null
                  if (!profile) return null
                  return {
                    id: profile.sub,
                    sub: profile.sub,
                    email: profile.email,
                    name: profile.name,
                    emailVerified: true,
                  }
                },
              },
            ],
          }),
        ]
      : []),
  ]

  return betterAuth({
    baseURL: config.appUrl,
    basePath: "/api/auth",
    secret,
    telemetry: { enabled: false },
    // Only the routes in BETTER_AUTH_ROUTES reach Better Auth, and none of them sends mail.
    // Code sends carry our own per-address and per-IP limits in Postgres, shared by both replicas.
    rateLimit: { enabled: false },
    database: drizzleAdapter(config.db, {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    advanced: { cookiePrefix: "opencv", database: { generateId: "uuid" } },
    user: {
      additionalFields: {
        timeZone: { type: "string", required: false, input: false },
        startPage: { type: "string", required: false, input: false },
        plan: { type: "string", required: false, input: false },
        notifyEmail: { type: "boolean", required: false, input: false },
        notifyBrowser: { type: "boolean", required: false, input: false },
      },
    },
    account: { accountLinking: { enabled: true, trustedProviders: GOOGLE_PROVIDERS } },
    socialProviders: config.google
      ? { google: { ...config.google, prompt: "select_account" } }
      : {},
    plugins,
  })
}

export type Auth = ReturnType<typeof createAuth>

type SessionUser = {
  id: string
  email: string
  name: string
  timeZone?: string | null
  startPage?: string | null
}

const needsName = (u: SessionUser) => u.name.trim() === ""
const isSetUp = (u: SessionUser) => u.timeZone != null

/** Where a person goes right after a log-in: the first run, or `next`, or their start page. */
export function afterLogin(u: SessionUser, next: string | null | undefined): string {
  const target = safeNext(next)
  if (needsName(u) || !isSetUp(u)) {
    return target ? `/welcome?next=${encodeURIComponent(target)}` : "/welcome"
  }
  return target ?? startPath(u.startPage)
}

const Email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "Enter an email address like name@example.com." }))

const SendBody = z.object({ email: Email, locale: z.unknown().optional() })
const VerifyBody = z.object({
  email: Email,
  code: z.string().regex(/^\d{6}$/, "The code is 6 digits."),
  next: z.string().optional(),
})
const NameBody = z.object({
  name: z
    .string()
    .transform((value) => toNfc(value).trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1, "Enter your name.").max(80, "Use 80 characters or fewer.")),
})

export function createAuth(config: AuthConfig) {
  const secret = config.secret ?? DEV_SECRET
  const now = config.now ?? (() => new Date())
  const db = config.db
  const better = makeBetterAuth(config, secret)
  const googleProvider: GoogleProvider = config.mockOidc
    ? MOCK_PROVIDER_ID
    : config.google
      ? "google"
      : null

  const sign = (value: string) =>
    createHmac("sha256", `${secret}:login-browser`).update(value).digest("base64url")

  const clientIp = (c: Context) =>
    clientIpFrom(
      c.req.raw.headers,
      (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming
        ?.socket?.remoteAddress,
      config.trustProxy,
    )

  function readBrowser(c: Context): string | null {
    const raw = getCookie(c, BROWSER_COOKIE)
    const [id, mac] = raw?.split(".") ?? []
    if (!id || !mac) return null
    return safeEqual(sign(id), mac) ? id : null
  }

  function bindBrowser(c: Context): string {
    const existing = readBrowser(c)
    if (existing) return existing
    const id = randomUUID()
    setCookie(c, BROWSER_COOKIE, `${id}.${sign(id)}`, {
      path: "/api/login",
      httpOnly: true,
      sameSite: "Lax",
      secure: config.appUrl.startsWith("https://"),
      maxAge: 3600,
    })
    return id
  }

  async function nextAllowedAt(q: Db, email: string, ip: string, at: Date): Promise<Date> {
    const byAddress = await q
      .select({ sentAt: loginSends.sentAt })
      .from(loginSends)
      .where(
        and(
          eq(loginSends.email, email),
          gt(loginSends.sentAt, new Date(at.getTime() - ADDRESS_WINDOW_MS)),
        ),
      )
      .orderBy(loginSends.sentAt)
    const byIp = await q
      .select({ sentAt: loginSends.sentAt })
      .from(loginSends)
      .where(
        and(eq(loginSends.ip, ip), gt(loginSends.sentAt, new Date(at.getTime() - IP_WINDOW_MS))),
      )
      .orderBy(loginSends.sentAt)
    const times = [0]
    const last = byAddress.at(-1)
    if (last) times.push(last.sentAt.getTime() + RESEND_COOLDOWN_MS)
    const addressBlocker = byAddress[byAddress.length - SENDS_PER_ADDRESS]
    if (addressBlocker) times.push(addressBlocker.sentAt.getTime() + ADDRESS_WINDOW_MS)
    const ipBlocker = byIp[byIp.length - SENDS_PER_IP]
    if (ipBlocker) times.push(ipBlocker.sentAt.getTime() + IP_WINDOW_MS)
    return new Date(Math.max(...times))
  }

  const hashCode = (email: string, browserId: string, code: string) =>
    createHmac("sha256", `${secret}:login-code`)
      .update(`${email}:${browserId}:${code}`)
      .digest("hex")

  /**
   * Each browser checks only the latest code it asked for, so a send from someone else's
   * browser never replaces this person's live code. A right code is spent on first use.
   */
  async function checkCode(
    email: string,
    browserId: string | null,
    code: string,
    at: Date,
  ): Promise<"ok" | "wrong_code" | "locked" | "other_browser"> {
    return db.transaction(async (tx) => {
      await tx.execute(sqlLock(email))
      // A send without a hash came from a release before 0013, during a rollback; it never verifies.
      const live = and(
        gt(loginSends.sentAt, new Date(at.getTime() - CODE_TTL_S * 1000)),
        isNotNull(loginSends.codeHash),
      )
      const [sent] = browserId
        ? await tx
            .select()
            .from(loginSends)
            .where(and(eq(loginSends.email, email), eq(loginSends.browserId, browserId), live))
            .orderBy(desc(loginSends.sentAt))
            .limit(1)
        : []
      if (!sent) {
        const [elsewhere] = await tx
          .select({ id: loginSends.id })
          .from(loginSends)
          .where(and(eq(loginSends.email, email), live))
          .limit(1)
        return elsewhere ? "other_browser" : "wrong_code"
      }
      if (sent.attempts >= CODE_ATTEMPTS) return "locked"
      const right =
        sent.codeHash !== null && safeEqual(sent.codeHash, hashCode(email, sent.browserId, code))
      await tx
        .update(loginSends)
        .set({ attempts: right ? CODE_ATTEMPTS : sent.attempts + 1 })
        .where(eq(loginSends.id, sent.id))
      return right ? "ok" : "wrong_code"
    })
  }

  async function sessionUser(request: Request): Promise<SessionUser | null> {
    const found = await better.api.getSession({ headers: request.headers })
    return found ? (found.user as SessionUser) : null
  }

  /** The first-run defaults. Safe to repeat: it only fills what is missing. */
  async function ensureDefaults(u: SessionUser): Promise<void> {
    const ctx = await better.$context
    if (!isSetUp(u)) {
      await ctx.internalAdapter.updateUser(u.id, {
        timeZone: DEFAULT_ZONE,
        startPage: u.startPage ?? DEFAULT_START_PAGE,
        plan: "free",
        notifyEmail: true,
        notifyBrowser: true,
      })
    }
    await db.insert(userClock).values({ userId: u.id }).onConflictDoNothing()
  }

  async function identify(request: Request): Promise<UserId | null> {
    const u = await sessionUser(request)
    if (!u) return null
    if (!isSetUp(u) && !needsName(u)) await ensureDefaults(u)
    return UserId.parse(u.id)
  }

  const routes = new Hono()
  const verifyLimited = slidingWindow(VERIFY_RATE)

  routes.all("/auth/*", async (c) => {
    // Codes go only through /api/login, which binds them to a browser and limits sends.
    const path = new URL(c.req.url).pathname.slice("/api/auth".length)
    const allowed = BETTER_AUTH_ROUTES.some(([m, p]) => m === c.req.method && p.test(path))
    if (!allowed) return c.json({ code: "not_found" }, 404)
    return better.handler(c.req.raw)
  })

  routes.get("/login/options", (c) => c.json({ google: googleProvider }))

  routes.get("/login/code", async (c) => {
    const email = Email.safeParse(c.req.query("email"))
    if (!email.success) return c.json(schemaError(email.error), 400)
    const at = now()
    return c.json(wait(await nextAllowedAt(db, email.data, clientIp(c), at), at))
  })

  routes.post("/login/code", async (c) => {
    const body = SendBody.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json(schemaError(body.error), 400)
    const email = body.data.email
    const ip = clientIp(c)
    const browserId = bindBrowser(c)
    const at = now()
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0")

    const allowedAt = await db.transaction(async (tx) => {
      await tx.execute(sqlLock(email))
      const allowed = await nextAllowedAt(tx, email, ip, at)
      if (allowed > at) return allowed
      await tx
        .insert(loginSends)
        .values({ email, ip, browserId, sentAt: at, codeHash: hashCode(email, browserId, code) })
      return null
    })
    if (allowedAt) {
      return c.json({ code: "limit_reached", ...wait(allowedAt, at) }, 429)
    }
    await config.mailer.send(loginCodeMail(email, code, mailLocale(body.data.locale)))
    return c.json({
      email,
      ...wait(await nextAllowedAt(db, email, ip, at), at),
      expiresAt: new Date(at.getTime() + CODE_TTL_S * 1000).toISOString(),
    })
  })

  routes.post("/login/verify", async (c) => {
    const body = VerifyBody.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json(schemaError(body.error), 400)
    const { email, code, next } = body.data
    const at = now().getTime()
    const retryAt = verifyLimited(clientIp(c), at)
    if (retryAt) return c.json({ code: "too_fast", retryAfterMs: retryAt - at }, 429)
    const verdict = await checkCode(email, readBrowser(c), code, now())
    if (verdict === "other_browser") return c.json({ code: verdict }, 403)
    if (verdict !== "ok") return c.json({ code: verdict }, 400)

    // The code is spent above, so a session is minted through Better Auth's one-time path.
    const otp = await better.api.createVerificationOTP({ body: { email, type: "sign-in" } })
    const loggedIn = await logIn(email, otp, c.req.raw.headers)
    for (const cookie of loggedIn.headers.getSetCookie())
      c.header("set-cookie", cookie, { append: true })
    deleteCookie(c, BROWSER_COOKIE, { path: "/api/login" })
    return c.json({ next: afterLogin(loggedIn.response.user as SessionUser, next) })
  })

  const logIn = (email: string, otp: string, headers: Headers) =>
    better.api.signInEmailOTP({ body: { email, otp }, headers, returnHeaders: true })

  routes.get("/me", async (c) => {
    const u = await sessionUser(c.req.raw)
    if (!u) return c.json({ code: "unauthenticated" }, 401)
    const linked = await db
      .select({ providerId: account.providerId })
      .from(account)
      .where(and(eq(account.userId, u.id), inArray(account.providerId, GOOGLE_PROVIDERS)))
      .limit(1)
    return c.json({
      id: u.id,
      email: u.email,
      name: u.name,
      needsName: needsName(u),
      setUp: isSetUp(u),
      startPath: startPath(u.startPage),
      google: linked.length > 0,
    })
  })

  routes.post("/me/name", async (c) => {
    if (!(await sessionUser(c.req.raw))) return c.json({ code: "unauthenticated" }, 401)
    const body = NameBody.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json(schemaError(body.error), 400)
    await better.api.updateUser({ body: { name: body.data.name }, headers: c.req.raw.headers })
    return c.json({ name: body.data.name })
  })

  routes.post("/me/setup", async (c) => {
    const u = await sessionUser(c.req.raw)
    if (!u) return c.json({ code: "unauthenticated" }, 401)
    if (needsName(u)) return c.json({ code: "needs_name" }, 409)
    await ensureDefaults(u)
    return c.json({ startPath: startPath(u.startPage) })
  })

  const outbox = config.devRoutes ? config.mailer.outbox : null
  if (outbox) {
    routes.get("/dev/outbox", (c) => {
      const to = c.req.query("to")?.toLowerCase()
      const mail = outbox.filter((m) => !to || m.to === to).reverse()
      return c.json(mail.map((m) => ({ ...m, code: /\b(\d{6})\b/.exec(m.subject)?.[1] ?? null })))
    })
  }
  if (config.devRoutes && config.mockOidc)
    routes.route("/dev/oidc", mockOidcRoutes({ secret, appUrl: config.appUrl }))

  /** Where `/` and `/login` send a person who is already logged in. */
  async function sessionTarget(request: Request, next: string | null): Promise<string | null> {
    const u = await sessionUser(request)
    return u ? afterLogin(u, next) : null
  }

  return { better, routes, identify, googleProvider, sessionTarget }
}

/** The browser counts down from `waitMs`, so its own clock never decides when Resend opens. */
function wait(allowedAt: Date, at: Date) {
  return {
    nextAllowedAt: allowedAt.toISOString(),
    waitMs: Math.max(0, allowedAt.getTime() - at.getTime()),
  }
}

function sqlLock(email: string) {
  return sql`select pg_advisory_xact_lock(hashtext(${`login:${email}`}))`
}

/**
 * The client address, read only from the header the deploy's proxy sets. A client can send any
 * header, so with no trusted proxy only the socket address counts. Railway appends the address
 * it saw as the last `x-forwarded-for` hop; Cloudflare overwrites `cf-connecting-ip`.
 */
export function clientIpFrom(
  headers: Headers,
  socketAddress: string | undefined,
  trust: TrustProxy | undefined,
): string {
  const fromProxy =
    trust === "cloudflare"
      ? headers.get("cf-connecting-ip")?.trim()
      : trust === "railway"
        ? // Railway's edge sets the client as the leftmost entry; a CDN hop appends after it.
          // https://station.railway.com/questions/which-header-should-i-rely-on-for-real-c-d78a6f96
          headers.get("x-forwarded-for")?.split(",")[0]?.trim()
        : undefined
  return fromProxy || socketAddress || "unknown"
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

function schemaError(error: z.ZodError) {
  const issue = error.issues[0]
  return { code: "schema", path: issue?.path.join(".") ?? "", message: issue?.message ?? "" }
}
