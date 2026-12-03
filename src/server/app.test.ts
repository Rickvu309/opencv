import { describe, expect, it, vi } from "vitest"
import { Hono } from "hono"
import { createApp } from "./app.ts"
import { LineFull } from "./db/user-tx.ts"

const SHELL = '<!doctype html><div id="root"></div>'

const app = createApp({
  web: {
    shell: async () => SHELL,
    assets: (_c, next) => next(),
  },
})

describe("app", () => {
  it("answers /health with ok", async () => {
    const res = await app.request("/health")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe("ok")
  })

  it("returns 404 JSON for an unknown /api path", async () => {
    const res = await app.request("/api/nope")
    expect(res.status).toBe(404)
    expect(res.headers.get("content-type")).toContain("application/json")
    expect(await res.json()).toEqual({ error: "not_found" })
  })

  it("serves the SPA shell under an app prefix and a real 404 elsewhere", async () => {
    const shell = await app.request("/apply/anything")
    expect(shell.status).toBe(200)
    expect(await shell.text()).toBe(SHELL)
    expect(shell.headers.get("x-robots-tag")).toBe("noindex")

    expect((await app.request("/")).status).toBe(200)
    expect((await app.request("/applyx")).status).toBe(404)
    expect((await app.request("/nope")).status).toBe(404)
  })

  it("words the HTML 404 in the browser's language, Vietnamese or else English", async () => {
    const page = async (acceptLanguage?: string) => {
      const res = await app.request(
        "/nope",
        acceptLanguage ? { headers: { "accept-language": acceptLanguage } } : {},
      )
      expect(res.status).toBe(404)
      expect(res.headers.get("vary")).toContain("accept-language")
      return res.text()
    }
    expect(await page("vi-VN,vi;q=0.9,en;q=0.8")).toContain('<html lang="vi">')
    expect(await page("vi-VN")).toContain("<h1>Không tìm thấy</h1>")
    expect(await page("fr-FR,vi;q=0.5")).toContain('<html lang="vi">')
    expect(await page("en-US,vi;q=0.9")).toContain("<h1>Not found</h1>")
    expect(await page("vi;q=0,en")).toContain('<html lang="en">')
    expect(await page()).toContain('<html lang="en">')
  })

  it("sets security headers on every response", async () => {
    for (const path of ["/", "/health", "/api/nope", "/nope"]) {
      const res = await app.request(path)
      expect(res.headers.get("content-security-policy"), path).toContain("default-src 'self'")
      expect(res.headers.get("strict-transport-security"), path).toBeTruthy()
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff")
    }
  })

  it("answers a crash with 500 and logs no query params", async () => {
    const crashing = createApp({
      web: {
        shell: async () => {
          throw new Error(
            'Failed query: update "demo_notes" set "text" = $1\nparams: Linh private note',
            {
              cause: { code: "23505" },
            },
          )
        },
        assets: (_c, next) => next(),
      },
    })
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const res = await crashing.request("/")
    expect(res.status).toBe(500)
    expect(log).toHaveBeenCalledWith("GET / failed: Error (23505)")
    expect(JSON.stringify(log.mock.calls)).not.toContain("private note")
    log.mockRestore()
  })

  it("answers too_fast, not 500, when a person's write line is full on any route", async () => {
    const routes = new Hono().post("/burst", () => {
      throw new LineFull()
    })
    const res = await createApp({
      web: { shell: async () => "", assets: (_c, next) => next() },
      auth: routes,
    }).request("/api/burst", { method: "POST" })
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ code: "too_fast", retryAfterMs: 1000 })
  })
})
