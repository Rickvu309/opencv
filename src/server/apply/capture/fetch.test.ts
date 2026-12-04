import { type Server, type ServerResponse, createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { FETCH_LIMITS, guardedFetch, isPublicAddress } from "./fetch.ts"

const loopbackOnly = (address: string) => address === "127.0.0.1"

let server: Server
let base: string
let hits = 0

const html = (res: ServerResponse, body: string) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" })
  res.end(body)
}

beforeAll(async () => {
  server = createServer((req, res) => {
    hits += 1
    const path = req.url ?? "/"
    if (path === "/ok") return html(res, "<title>Marketing intern</title>")
    if (path.startsWith("/loop")) {
      res.writeHead(302, { location: `/loop${Number(path.slice(5) || 0) + 1}` })
      return res.end()
    }
    if (path === "/hop") {
      res.writeHead(301, { location: "/ok" })
      return res.end()
    }
    if (path === "/to-metadata") {
      res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" })
      return res.end()
    }
    if (path === "/big") {
      res.writeHead(200, { "content-type": "text/html" })
      const block = `<p>${"x".repeat(1020)}</p>`
      for (let i = 0; i < 600; i++) res.write(block)
      return res.end()
    }
    if (path === "/slow") {
      const timer = setTimeout(() => html(res, "<p>late</p>"), 9_000)
      res.on("close", () => clearTimeout(timer))
      return
    }
    if (path === "/challenge") {
      res.writeHead(403, { "content-type": "text/html" })
      return res.end("<title>Just a moment...</title>")
    }
    if (path === "/json") {
      res.writeHead(200, { "content-type": "application/json" })
      return res.end("{}")
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.closeAllConnections()
  server.close()
})

describe("isPublicAddress", () => {
  it("refuses private, loopback, link-local, metadata and mapped addresses", () => {
    for (const address of [
      "10.1.2.3",
      "127.0.0.1",
      "169.254.169.254",
      "172.20.0.1",
      "192.168.1.1",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "::",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "::ffff:a9fe:a9fe",
      "64:ff9b::a9fe:a9fe",
      "not an ip",
    ]) {
      expect(isPublicAddress(address), address).toBe(false)
    }
  })

  it("accepts public addresses", () => {
    for (const address of ["8.8.8.8", "104.16.0.1", "2606:4700::6810:1"]) {
      expect(isPublicAddress(address), address).toBe(true)
    }
  })
})

describe("guardedFetch", () => {
  it("refuses private IPs before any request leaves", async () => {
    const before = hits
    for (const link of [
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.1/",
      "http://[::1]/",
      "http://[::ffff:127.0.0.1]/",
      `${base}/ok`,
    ]) {
      expect(await guardedFetch(link), link).toEqual({ ok: false, reason: "blocked_address" })
    }
    expect(hits).toBe(before)
  })

  it("refuses a name that resolves to a private address", async () => {
    const port = (server.address() as AddressInfo).port
    expect(await guardedFetch(`http://localhost:${port}/ok`)).toEqual({
      ok: false,
      reason: "blocked_address",
    })
  })

  it("re-checks every redirect hop", async () => {
    expect(await guardedFetch(`${base}/to-metadata`, { allowAddress: loopbackOnly })).toEqual({
      ok: false,
      reason: "blocked_address",
    })
  })

  it("follows a redirect to the page", async () => {
    const res = await guardedFetch(`${base}/hop`, { allowAddress: loopbackOnly })
    expect(res).toMatchObject({ ok: true, finalUrl: `${base}/ok`, truncated: false })
  })

  it("stops a redirect loop after the limit", async () => {
    const before = hits
    expect(await guardedFetch(`${base}/loop0`, { allowAddress: loopbackOnly })).toEqual({
      ok: false,
      reason: "too_many_redirects",
    })
    expect(hits - before).toBe(FETCH_LIMITS.maxRedirects + 1)
  })

  it("cuts a 600 KB body at 512 KB", async () => {
    const res = await guardedFetch(`${base}/big`, { allowAddress: loopbackOnly })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.truncated).toBe(true)
    expect(Buffer.byteLength(res.html)).toBeLessThanOrEqual(FETCH_LIMITS.maxBytes)
  })

  it("gives up on a 9 s server at 8 s", { timeout: 15_000 }, async () => {
    const started = performance.now()
    expect(await guardedFetch(`${base}/slow`, { allowAddress: loopbackOnly })).toEqual({
      ok: false,
      reason: "timeout",
    })
    const took = performance.now() - started
    expect(took).toBeGreaterThanOrEqual(FETCH_LIMITS.timeoutMs - 50)
    expect(took).toBeLessThan(9_000)
  })

  it("reports a challenge as blocked and a non-page as not HTML", async () => {
    expect(await guardedFetch(`${base}/challenge`, { allowAddress: loopbackOnly })).toEqual({
      ok: false,
      reason: "blocked",
      status: 403,
    })
    expect(await guardedFetch(`${base}/json`, { allowAddress: loopbackOnly })).toEqual({
      ok: false,
      reason: "not_html",
    })
  })
})
