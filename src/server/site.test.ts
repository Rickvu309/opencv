import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gunzipSync } from "node:zlib"
import { afterAll, describe, expect, it } from "vitest"
import { createApp } from "./app.ts"
import { loadSite, type SessionTarget, type SiteHost, sitePath } from "./site.ts"
import { prodWeb } from "./web.ts"

const SHELL = '<!doctype html><div id="root"></div>'
const LANDING = "<!doctype html><title>opencv. Landing</title>"
const PRICING = "<!doctype html><title>opencv. Pricing</title>"
const NOT_FOUND = "<!doctype html><title>opencv. Page not found</title>"

const FILES: Record<string, { body: string; type: string }> = {
  "/": { body: LANDING, type: "text/html; charset=utf-8" },
  "/pricing": { body: PRICING, type: "text/html; charset=utf-8" },
  "/blog/stop-mass-applying": {
    body: "<!doctype html><title>post</title>",
    type: "text/html; charset=utf-8",
  },
  "/sitemap.xml": { body: "<urlset></urlset>", type: "application/xml; charset=utf-8" },
  "/robots.txt": { body: "User-agent: *\nDisallow: /api/\n", type: "text/plain; charset=utf-8" },
}

const site: SiteHost = {
  file: (path) => FILES[path] ?? null,
  notFound: NOT_FOUND,
  assets: (_c, next) => next(),
}

const VALID = "opencv.session_token=good"
const INVALID = "opencv.session_token=stale"

// A valid cookie belongs to a person whose start page is Coach.
const session: SessionTarget = async (request, next) => {
  const cookie = request.headers.get("cookie") ?? ""
  if (cookie.includes("slow")) await new Promise((r) => setTimeout(r, 500))
  if (!cookie.includes("good")) return null
  return next === "/cvs/1" ? next : "/home"
}

const app = createApp({
  web: { shell: async () => SHELL, assets: (_c, next) => next() },
  site,
  session,
})

const get = (path: string, headers: Record<string, string> = {}) => app.request(path, { headers })

describe("who answers which URL", () => {
  it("sends app.opencv.me and www.opencv.me to opencv.me with a 301, path and query kept", async () => {
    for (const host of ["app.opencv.me", "www.opencv.me"]) {
      const res = await get("/blog?ref=x", { host })
      expect(res.status, host).toBe(301)
      expect(res.headers.get("location")).toBe("https://opencv.me/blog?ref=x")
    }
    expect((await get("/blog/stop-mass-applying", { host: "opencv.me" })).status).toBe(200)
  })

  it("leaves /health and /api to the API", async () => {
    expect(await (await get("/health")).text()).toBe("ok")
    const api = await get("/api/nope")
    expect(api.status).toBe(404)
    expect(await api.json()).toEqual({ error: "not_found" })
  })

  it("serves the landing on / without a session cookie, cached at the edge", async () => {
    const res = await get("/")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(LANDING)
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=300")
    // A shared cache must not hand this page to a request that carries a session.
    expect(res.headers.get("vary")).toContain("cookie")
  })

  it("sends a logged-in person on / to their start page, never cached", async () => {
    const res = await get("/", { cookie: VALID })
    expect(res.status).toBe(302)
    expect(res.headers.get("location")).toBe("/home")
    expect(res.headers.get("cache-control")).toBe("private, no-store")
  })

  it("serves the landing on / with an invalid cookie and clears it", async () => {
    const res = await get("/", { cookie: INVALID })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(LANDING)
    expect(res.headers.get("cache-control")).toBe("private, no-store")
    expect(res.headers.get("set-cookie")).toMatch(/^opencv\.session_token=; Max-Age=0; Path=\//)
  })

  it("falls back to the landing when the session check takes over 150 ms", async () => {
    const started = performance.now()
    const res = await get("/", { cookie: "opencv.session_token=good-slow" })
    expect(performance.now() - started).toBeLessThan(400)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(LANDING)
    expect(res.headers.get("set-cookie")).toBeNull()
  })

  it("answers the old log-in paths with a 301 to /login, query kept", async () => {
    for (const path of ["/sign-in", "/sign-up", "/signin"]) {
      const res = await get(`${path}?next=/apply`)
      expect(res.status, path).toBe(301)
      expect(res.headers.get("location")).toBe("/login?next=/apply")
    }
  })

  it("answers the pre-redesign Coach and Paper paths with a 301, query kept", async () => {
    const cases = [
      ["/coach", "/home"],
      ["/coach/7b0c?x=1", "/chats/7b0c?x=1"],
      ["/paper", "/cvs"],
      ["/paper/9a1e", "/cvs/9a1e"],
    ] as const
    for (const [path, to] of cases) {
      const res = await get(path)
      expect(res.status, path).toBe(301)
      expect(res.headers.get("location")).toBe(to)
    }
  })

  it("sends a logged-in person on /login to their start page or a safe next", async () => {
    const home = await get("/login", { cookie: VALID })
    expect(home.status).toBe(302)
    expect(home.headers.get("location")).toBe("/home")

    const next = await get("/login?next=/cvs/1", { cookie: VALID })
    expect(next.headers.get("location")).toBe("/cvs/1")

    const out = await get("/login", { cookie: INVALID })
    expect(out.status).toBe(200)
    expect(await out.text()).toBe(SHELL)
  })

  it("serves a public page from its prerendered HTML", async () => {
    const res = await get("/pricing")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(PRICING)
    expect(res.headers.get("content-type")).toContain("text/html")
  })

  it("serves sitemap.xml and robots.txt", async () => {
    const sitemap = await get("/sitemap.xml")
    expect(sitemap.headers.get("content-type")).toContain("application/xml")
    const robots = await get("/robots.txt")
    expect(robots.headers.get("content-type")).toContain("text/plain")
    expect(await robots.text()).toContain("Disallow: /api/")
  })

  it("serves the SPA shell under an app prefix with noindex", async () => {
    const res = await get("/apply/12")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(SHELL)
    expect(res.headers.get("x-robots-tag")).toBe("noindex")
  })

  it("answers anything else with the site's 404 page and status 404", async () => {
    for (const path of ["/nope", "/blog/nope", "/stories", "/applyx"]) {
      const res = await get(path)
      expect(res.status, path).toBe(404)
      expect(await res.text()).toBe(NOT_FOUND)
    }
  })

  it("answers / with the plain 404 page when no site is built", async () => {
    const bare = createApp({
      web: { shell: async () => SHELL, assets: (_c, next) => next() },
      session,
    })
    const res = await bare.request("/", { headers: { "accept-language": "vi" } })
    expect(res.status).toBe(404)
    expect(await res.text()).toContain("<h1>Not found</h1>")
    // Cacheable, so a shared cache keys it by the session cookie.
    expect(res.headers.get("vary")).toContain("cookie")
  })
})

describe("loadSite", () => {
  const dirs: string[] = []
  afterAll(async () => {
    for (const dir of dirs) await rm(dir, { recursive: true, force: true })
  })

  it("maps built files to their URL paths", () => {
    expect(sitePath("index.html")).toBe("/")
    expect(sitePath("pricing.html")).toBe("/pricing")
    expect(sitePath("blog/stop-mass-applying.html")).toBe("/blog/stop-mass-applying")
    expect(sitePath("sitemap.xml")).toBe("/sitemap.xml")
    expect(sitePath("404.html")).toBeNull()
    expect(sitePath("_site/client.js")).toBeNull()
  })

  it("reads dist/site and serves it through the app", async () => {
    const dir = await mkdtemp(join(tmpdir(), "oc-site-"))
    dirs.push(dir)
    await mkdir(join(dir, "blog"))
    await writeFile(join(dir, "index.html"), LANDING)
    await writeFile(join(dir, "blog", "a-post.html"), "post")
    await writeFile(join(dir, "404.html"), NOT_FOUND)
    const loaded = await loadSite(dir, { required: true })
    const built = createApp({
      web: { shell: async () => SHELL, assets: (_c, next) => next() },
      site: loaded,
    })
    expect(await (await built.request("/")).text()).toBe(LANDING)
    expect(await (await built.request("/blog/a-post")).text()).toBe("post")
    const missing = await built.request("/nope")
    expect(missing.status).toBe(404)
    expect(await missing.text()).toBe(NOT_FOUND)
  })

  it("sends the site's pages and assets and the app's assets gzipped when the browser accepts it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "oc-site-"))
    dirs.push(dir)
    const page = `<!doctype html><title>opencv</title>${"<p>Tailor your CV.</p>".repeat(200)}`
    const script = `export const copy = ${JSON.stringify("Track every application. ".repeat(200))}`
    await mkdir(join(dir, "site", "_site"), { recursive: true })
    await mkdir(join(dir, "web", "assets"), { recursive: true })
    await writeFile(join(dir, "site", "index.html"), page)
    await writeFile(join(dir, "site", "_site", "landing-nav-x.js"), script)
    await writeFile(join(dir, "web", "index.html"), SHELL)
    await writeFile(join(dir, "web", "assets", "index-x.js"), script)
    const built = createApp({
      web: await prodWeb(join(dir, "web")),
      site: await loadSite(join(dir, "site"), { required: true }),
    })

    for (const [path, body] of [
      ["/", page],
      ["/_site/landing-nav-x.js", script],
      ["/assets/index-x.js", script],
    ] as const) {
      const res = await built.request(path, { headers: { "accept-encoding": "br, gzip" } })
      expect(res.status, path).toBe(200)
      expect(res.headers.get("content-encoding"), path).toBe("gzip")
      expect(res.headers.get("vary"), path).toMatch(/accept-encoding/i)
      expect(res.headers.get("content-security-policy"), path).toContain("script-src 'self'")
      expect(res.headers.get("strict-transport-security"), path).toContain("max-age=")
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff")
      const bytes = Buffer.from(await res.arrayBuffer())
      expect(bytes.length, path).toBeLessThan(body.length / 4)
      expect(gunzipSync(bytes).toString("utf8"), path).toBe(body)

      const plain = await built.request(path)
      expect(plain.headers.get("content-encoding"), path).toBeNull()
      expect(await plain.text(), path).toBe(body)
    }
  })

  it("refuses to start without a build when the site is required", async () => {
    await expect(loadSite(join(tmpdir(), "oc-site-missing"), { required: true })).rejects.toThrow()
  })
})
