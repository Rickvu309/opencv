import { describe, expect, it } from "vitest"
import { createApp } from "./app.ts"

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

  it("sets security headers on every response", async () => {
    for (const path of ["/", "/health", "/api/nope", "/nope"]) {
      const res = await app.request(path)
      expect(res.headers.get("content-security-policy"), path).toContain("default-src 'self'")
      expect(res.headers.get("strict-transport-security"), path).toBeTruthy()
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff")
    }
  })
})
