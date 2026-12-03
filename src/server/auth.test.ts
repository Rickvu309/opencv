import { sql } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { createApp } from "./app.ts"
import { type Auth, clientIpFrom, createAuth } from "./auth.ts"
import { VERIFY_RATE } from "./rate-limit.ts"
import { type Database, openDatabase } from "./db/client.ts"
import { logMailer, type Mailer } from "./mail.ts"

const APP_URL = "http://localhost:3000"

let database: Database
let mailer: Mailer
let auth: Auth
let app: ReturnType<typeof createApp>
let clock = new Date("2026-12-01T02:00:00.000Z")
const at = (seconds: number) => new Date(clock.getTime() + seconds * 1000)
let offset = 0

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
  mailer = logMailer(() => undefined)
  auth = createAuth({
    db: database.db,
    mailer,
    appUrl: APP_URL,
    mockOidc: true,
    devRoutes: true,
    now: () => at(offset),
  })
  app = createApp({
    web: { shell: async () => "", assets: (_c, next) => next() },
    auth: auth.routes,
  })
})
afterAll(async () => {
  await database.close()
})
beforeEach(() => {
  clock = new Date(clock.getTime() + 3_600_000)
  offset = 0
})

/** One browser profile: its own cookie jar. */
function browser() {
  const jar = new Map<string, string>()
  const request = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers)
    headers.set("origin", APP_URL)
    if (jar.size > 0) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "))
    const res = await app.request(new URL(path, APP_URL).toString(), { ...init, headers })
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";")
      const index = pair!.indexOf("=")
      const name = pair!.slice(0, index)
      const value = pair!.slice(index + 1)
      if (value === "" || /max-age=0/i.test(line)) jar.delete(name)
      else jar.set(name, value)
    }
    return res
  }
  const post = (path: string, body: unknown) =>
    request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  return { jar, request, post }
}

let emails = 0
const newEmail = () => `person${++emails}@example.test`
const lastCode = (email: string) => {
  const mail = mailer.outbox?.filter((m) => m.to === email).at(-1)
  return /\d{6}/.exec(mail?.subject ?? "")?.[0] ?? ""
}
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0")

describe("email codes", () => {
  it("refuses a code used from another browser and keeps it usable in the first", async () => {
    const email = newEmail()
    const first = browser()
    const other = browser()
    expect((await first.post("/api/login/code", { email })).status).toBe(200)
    const code = lastCode(email)

    const refused = await other.post("/api/login/verify", { email, code })
    expect(refused.status).toBe(403)
    expect(await refused.json()).toEqual({ code: "other_browser" })
    expect((await other.request("/api/me")).status).toBe(401)

    const accepted = await first.post("/api/login/verify", { email, code })
    expect(accepted.status).toBe(200)
    expect(await accepted.json()).toEqual({ next: "/welcome" })
    expect((await first.request("/api/me")).status).toBe(200)
  })

  it("keeps a person's code working when someone else asks for a code to their address", async () => {
    const email = newEmail()
    const person = browser()
    const stranger = browser()
    await person.post("/api/login/code", { email })
    const code = lastCode(email)
    offset += 20
    expect((await stranger.post("/api/login/code", { email })).status).toBe(200)
    expect(lastCode(email)).not.toBe("")

    const accepted = await person.post("/api/login/verify", { email, code })
    expect(accepted.status).toBe(200)
    expect((await person.request("/api/me")).status).toBe(200)
  })

  // Rollback: the release before migration 0013 inserts sends without a code hash. Those inserts
  // must succeed, and such a send must never verify, while new sends keep working.
  it("accepts a send from the release before 0013 and never verifies it", async () => {
    const email = newEmail()
    const before0013 = newEmail()
    const person = browser()
    expect((await person.post("/api/login/code", { email })).status).toBe(200)
    const code = lastCode(email)
    const browserId = person.jar.get("opencv.login_browser")?.split(".")[0] ?? ""
    await database.db.execute(
      sql`INSERT INTO login_sends (email, ip, browser_id, sent_at) VALUES (${before0013}, '203.0.113.9', ${browserId}, ${at(offset).toISOString()})`,
    )
    const refused = await person.post("/api/login/verify", { email: before0013, code })
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({ code: "wrong_code" })
    expect((await person.post("/api/login/verify", { email, code })).status).toBe(200)
  })

  it("writes the code mail in the page's language", async () => {
    const vi = newEmail()
    await browser().post("/api/login/code", { email: vi, locale: "vi" })
    const mail = mailer.outbox?.filter((m) => m.to === vi).at(-1)
    expect(mail?.subject).toBe(`Mã opencv của bạn là ${lastCode(vi)}`)
    expect(mail?.text).toContain("Mã dùng được trong 5 phút")

    const en = newEmail()
    await browser().post("/api/login/code", { email: en })
    expect(mailer.outbox?.filter((m) => m.to === en).at(-1)?.subject).toBe(
      `Your opencv code is ${lastCode(en)}`,
    )
  })

  it("spends a code on its first use", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    const code = lastCode(email)
    const again = browser()
    again.jar.set("opencv.login_browser", person.jar.get("opencv.login_browser") ?? "")
    expect((await person.post("/api/login/verify", { email, code })).status).toBe(200)
    const replay = await again.post("/api/login/verify", { email, code })
    expect(replay.status).toBe(400)
    expect(await replay.json()).toEqual({ code: "locked" })
  })

  it("locks the code after three wrong attempts, even when the fourth is right", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    const code = lastCode(email)

    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await person.post("/api/login/verify", { email, code: wrong(code) })
      expect(await res.json()).toEqual({ code: "wrong_code" })
    }
    const fourth = await person.post("/api/login/verify", { email, code })
    expect(fourth.status).toBe(400)
    expect(await fourth.json()).toEqual({ code: "locked" })
    expect((await person.request("/api/me")).status).toBe(401)
  })

  it("refuses a fourth send to one address within 60 seconds", async () => {
    const email = newEmail()
    const person = browser()
    const send = async (seconds: number) => {
      offset = seconds
      return person.post("/api/login/code", { email })
    }

    const firstSend = await send(0)
    expect(await firstSend.json()).toMatchObject({ nextAllowedAt: at(15).toISOString() })
    const early = await send(5)
    expect(early.status).toBe(429)
    expect(await early.json()).toEqual({
      code: "limit_reached",
      nextAllowedAt: at(15).toISOString(),
      waitMs: 10_000,
    })

    expect((await send(15)).status).toBe(200)
    expect((await send(30)).status).toBe(200)
    const fourth = await send(45)
    expect(fourth.status).toBe(429)
    expect(await fourth.json()).toEqual({
      code: "limit_reached",
      nextAllowedAt: at(60).toISOString(),
      waitMs: 15_000,
    })
    expect(mailer.outbox?.filter((m) => m.to === email)).toHaveLength(3)

    const status = await person.request(`/api/login/code?email=${encodeURIComponent(email)}`)
    expect(await status.json()).toEqual({ nextAllowedAt: at(60).toISOString(), waitMs: 15_000 })
    expect((await send(60)).status).toBe(200)
  })
})

describe("first run", () => {
  it("asks a new person for a name, creates defaults once, then skips both", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    await person.post("/api/login/verify", { email, code: lastCode(email), next: "/paper" })
    expect(await (await person.request("/api/me")).json()).toMatchObject({
      needsName: true,
      setUp: false,
    })

    expect((await person.post("/api/me/setup", {})).status).toBe(409)
    const named = await person.post("/api/me/name", { name: "Nguyễn Văn Linh" })
    expect(await named.json()).toEqual({ name: "Nguyễn Văn Linh" })
    expect(await (await person.post("/api/me/setup", {})).json()).toEqual({ startPath: "/apply" })
    expect(await (await person.post("/api/me/setup", {})).json()).toEqual({ startPath: "/apply" })
    expect(await (await person.request("/api/me")).json()).toMatchObject({
      name: "Nguyễn Văn Linh",
      needsName: false,
      setUp: true,
    })

    offset = 30
    const again = browser()
    await again.post("/api/login/code", { email })
    const back = await again.post("/api/login/verify", {
      email,
      code: lastCode(email),
      next: "/paper",
    })
    expect(await back.json()).toEqual({ next: "/paper" })
  })

  it("never redirects off the app after logging in", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    const res = await person.post("/api/login/verify", {
      email,
      code: lastCode(email),
      next: "//evil.example/apply",
    })
    expect(await res.json()).toEqual({ next: "/welcome" })
  })
})

describe("mock OIDC", () => {
  it("links to the account that already has the email", async () => {
    const email = newEmail()
    const first = browser()
    await first.post("/api/login/code", { email })
    await first.post("/api/login/verify", { email, code: lastCode(email) })
    const { id } = await (await first.request("/api/me")).json()

    const person = browser()
    const start = await person.post("/api/auth/sign-in/social", {
      provider: "mock-google",
      callbackURL: "/welcome",
    })
    const { url } = await start.json()
    const authorize = new URL(url)
    expect(authorize.pathname).toBe("/api/dev/oidc/authorize")
    const approve = new URL("/api/dev/oidc/approve", APP_URL)
    approve.searchParams.set("redirect_uri", authorize.searchParams.get("redirect_uri")!)
    approve.searchParams.set("state", authorize.searchParams.get("state")!)
    approve.searchParams.set("email", email)
    approve.searchParams.set("name", "Linh Nguyen")
    const back = await person.request(approve.toString())
    expect(back.status).toBe(302)
    const callback = await person.request(back.headers.get("location")!)
    expect(callback.status).toBe(302)

    const me = await (await person.request("/api/me")).json()
    expect(me).toMatchObject({ id, email, google: true })
  })
})

describe("the routes of Better Auth", () => {
  it("are closed, so no code skips the browser binding", async () => {
    const person = browser()
    const send = await person.post("/api/auth/email-otp/send-verification-otp", {
      email: newEmail(),
      type: "sign-in",
    })
    expect(send.status).toBe(404)
    const verify = await person.post("/api/auth/sign-in/email-otp", { email: "a@b.c", otp: "1" })
    expect(verify.status).toBe(404)
  })

  it("are closed unless the product uses them, so none of them sends mail", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    await person.post("/api/login/verify", { email, code: lastCode(email) })
    const sent = mailer.outbox!.length

    const unused = [
      ["POST", "/forget-password/email-otp", { email }],
      ["POST", "/email-otp/request-password-reset", { email }],
      ["POST", "/email-otp/request-email-change", { newEmail: newEmail() }],
      ["POST", "/email-otp/check-verification-otp", { email, type: "sign-in", otp: "1" }],
      ["POST", "/request-password-reset", { email }],
      ["POST", "/send-verification-email", { email }],
      ["POST", "/change-email", { newEmail: newEmail() }],
      ["POST", "/sign-up/email", { email: newEmail(), password: "a-long-password", name: "x" }],
      ["POST", "/sign-in/email", { email, password: "a-long-password" }],
      ["GET", "/get-session", null],
      ["GET", "/list-accounts", null],
      ["POST", "/delete-user", {}],
      ["POST", "/sign-in/social/", { provider: "mock-google" }],
      ["POST", "/Sign-Out", {}],
      ["GET", "/callback/..%2Fforget-password", null],
    ] as const
    for (const [method, path, body] of unused) {
      const res =
        method === "GET"
          ? await person.request(`/api/auth${path}`)
          : await person.post(`/api/auth${path}`, body)
      expect({ method, path, status: res.status }).toEqual({ method, path, status: 404 })
    }
    expect(mailer.outbox!.length).toBe(sent)
    expect((await person.request("/api/me")).status).toBe(200)
  })

  it("send no code mail when called around /api/login", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    await person.post("/api/login/verify", { email, code: lastCode(email) })
    const sent = mailer.outbox!.length

    const api = auth.better.api
    await api.forgetPasswordEmailOTP({ body: { email } }).catch(() => null)
    await api.requestPasswordResetEmailOTP({ body: { email } }).catch(() => null)
    await api.sendVerificationOTP({ body: { email, type: "sign-in" } }).catch(() => null)
    expect(mailer.outbox!.length).toBe(sent)
  })

  it("still logs out", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    await person.post("/api/login/verify", { email, code: lastCode(email) })
    expect((await person.post("/api/auth/sign-out", {})).status).toBe(200)
    expect((await person.request("/api/me")).status).toBe(401)
  })
})

describe("the dev routes", () => {
  it("are not served outside local and preview, even with log mail and the mock provider", async () => {
    const closed = createAuth({
      db: database.db,
      mailer: logMailer(() => undefined),
      appUrl: APP_URL,
      mockOidc: true,
      devRoutes: false,
    })
    const closedApp = createApp({
      web: { shell: async () => "", assets: (_c, next) => next() },
      auth: closed.routes,
    })
    for (const path of ["/api/dev/outbox", "/api/dev/oidc/authorize"]) {
      expect((await closedApp.request(new URL(path, APP_URL).toString())).status).toBe(404)
    }
    const open = await app.request(new URL("/api/dev/outbox", APP_URL).toString())
    expect(open.status).toBe(200)
  })
})

describe("client address", () => {
  const headers = new Headers({
    "cf-connecting-ip": "203.0.113.9",
    "x-forwarded-for": "198.51.100.1, 192.0.2.7",
  })
  it("ignores client-sent headers when no proxy is trusted", () => {
    expect(clientIpFrom(headers, "10.0.0.2", undefined)).toBe("10.0.0.2")
  })
  it("reads only the header the trusted proxy sets", () => {
    expect(clientIpFrom(headers, "10.0.0.2", "cloudflare")).toBe("203.0.113.9")
    expect(clientIpFrom(headers, "10.0.0.2", "railway")).toBe("198.51.100.1")
  })
  it("reads the client, not the CDN edge, behind Railway's Fastly hop", () => {
    const viaCdn = new Headers({ "x-forwarded-for": "198.51.100.1, 151.101.2.15" })
    const direct = new Headers({ "x-forwarded-for": "198.51.100.1" })
    expect(clientIpFrom(viaCdn, "10.0.0.2", "railway")).toBe("198.51.100.1")
    expect(clientIpFrom(direct, "10.0.0.2", "railway")).toBe("198.51.100.1")
  })

  it("limits code checks per client address", async () => {
    const email = newEmail()
    const person = browser()
    await person.post("/api/login/code", { email })
    let last = 0
    for (let i = 0; i <= VERIFY_RATE.max; i++) {
      last = (await person.post("/api/login/verify", { email, code: "000000" })).status
    }
    expect(last).toBe(429)
  })
})
