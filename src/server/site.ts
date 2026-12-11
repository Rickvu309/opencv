import { readdir, readFile } from "node:fs/promises"
import { join, relative, sep } from "node:path"
import { serveStatic } from "@hono/node-server/serve-static"
import { type Context, Hono, type MiddlewareHandler } from "hono"
import { deleteCookie, getCookie } from "hono/cookie"
import { LEGACY_APP_PATHS, legacyAppPath } from "../domain/routes.ts"

/** The prerendered site from `src/site/prerender.ts`, keyed by URL path. */
export type SiteHost = {
  /** HTML for a public page, sitemap.xml or robots.txt, or null. */
  file(path: string): { body: string; type: string } | null
  notFound: string
  assets: MiddlewareHandler
}

/** Where a session goes after `/` or `/login`, or null when the cookie is not a session. */
export type SessionTarget = (request: Request, next: string | null) => Promise<string | null>

export const CANONICAL_HOST = "opencv.me"
const ALIAS_HOSTS = new Set(["app.opencv.me", "www.opencv.me"])
const LEGACY_LOGIN = ["/sign-in", "/sign-up", "/signin"]
export const SESSION_CHECK_MS = 150
const SITE_CACHE = "public, s-maxage=300"
const NO_STORE = "private, no-store"

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
}

/** `app.opencv.me` and `www.opencv.me` answer 301 to the same path and query on `opencv.me`. */
export const canonicalHost: MiddlewareHandler = async (c, next) => {
  const host = c.req.header("host")?.split(":")[0]?.toLowerCase()
  if (host && ALIAS_HOSTS.has(host)) {
    const url = new URL(c.req.url)
    return c.redirect(`https://${CANONICAL_HOST}${url.pathname}${url.search}`, 301)
  }
  await next()
}

// Better Auth names its cookies `opencv.*`, with `__Secure-` in front over HTTPS.
function sessionCookies(c: Context): string[] {
  return Object.keys(getCookie(c)).filter((name) => /^(__Secure-)?opencv\./.test(name))
}

type Lookup = { kind: "session"; to: string } | { kind: "none" } | { kind: "unknown" }

/** The session check on `/` and `/login`, bounded so a slow database never holds the page. */
async function lookUp(c: Context, target: SessionTarget, next: string | null): Promise<Lookup> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<Lookup>((resolve) => {
    timer = setTimeout(() => resolve({ kind: "unknown" }), SESSION_CHECK_MS)
  })
  const check = target(c.req.raw, next).then(
    (to): Lookup => (to ? { kind: "session", to } : { kind: "none" }),
    (): Lookup => ({ kind: "unknown" }),
  )
  try {
    return await Promise.race([check, timeout])
  } finally {
    clearTimeout(timer)
  }
}

export function siteRoutes(site: SiteHost, session: SessionTarget | undefined): Hono {
  const routes = new Hono()

  for (const path of LEGACY_LOGIN) {
    routes.get(path, (c) => c.redirect(`/login${new URL(c.req.url).search}`, 301))
  }
  for (const { from } of LEGACY_APP_PATHS) {
    const moved = (c: Context) => {
      const url = new URL(c.req.url)
      return c.redirect(`${legacyAppPath(url.pathname) ?? "/"}${url.search}`, 301)
    }
    routes.get(from, moved)
    routes.get(`${from}/*`, moved)
  }

  routes.get("/", async (c) => {
    const landing = site.file("/")
    const cookies = sessionCookies(c)
    // The answer depends on the session cookie, so a shared cache keys it by cookie.
    c.header("vary", "cookie")
    if (cookies.length === 0 || !session) {
      c.header("cache-control", SITE_CACHE)
      return landing ? c.html(landing.body) : c.notFound()
    }
    // With a session cookie the answer depends on the person, so no cache may keep it.
    c.header("cache-control", NO_STORE)
    const found = await lookUp(c, session, null)
    if (found.kind === "session") return c.redirect(found.to, 302)
    if (found.kind === "none") {
      for (const name of cookies) {
        deleteCookie(c, name, { path: "/", secure: name.startsWith("__Secure-") })
      }
    }
    return landing ? c.html(landing.body) : c.notFound()
  })

  routes.use("/login", async (c, next) => {
    if (c.req.method !== "GET" || !session || sessionCookies(c).length === 0) return next()
    const found = await lookUp(c, session, c.req.query("next") ?? null)
    if (found.kind !== "session") return next()
    c.header("cache-control", NO_STORE)
    return c.redirect(found.to, 302)
  })

  routes.use(site.assets)
  return routes
}

/** Serves a public page, sitemap.xml or robots.txt. Runs after the app prefixes. */
export function sitePages(site: SiteHost): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") return next()
    const found = site.file(c.req.path)
    if (!found) return next()
    c.header("cache-control", SITE_CACHE)
    return c.body(found.body, 200, { "content-type": found.type })
  }
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join("/"))
}

/** URL path for a file in dist/site: `index.html` is `/`, `blog/x.html` is `/blog/x`. */
export function sitePath(file: string): string | null {
  if (file === "404.html" || file.startsWith("_site/") || file.startsWith(".vite/")) return null
  if (file === "index.html") return "/"
  if (file.endsWith(".html")) return `/${file.slice(0, -".html".length)}`
  if (file === "sitemap.xml" || file === "robots.txt") return `/${file}`
  return null
}

const MISSING_SITE =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Not found</title></head><body><h1>Not found</h1></body></html>'

/** No site build: every site path is a 404. */
export const EMPTY_SITE: SiteHost = {
  file: () => null,
  notFound: MISSING_SITE,
  assets: (_c, next) => next(),
}

/**
 * Loads dist/site into memory once. The site is about twenty small files. A missing build is
 * an error in production; in development the app still runs and `pnpm build:site` fills it.
 */
export async function loadSite(distDir: string, options: { required: boolean }): Promise<SiteHost> {
  const files = new Map<string, { body: string; type: string }>()
  let notFound = MISSING_SITE
  let names: string[] = []
  try {
    names = await listFiles(distDir)
  } catch (error) {
    if (options.required) throw error
    console.warn("site: dist/site is missing, run pnpm build:site")
  }
  for (const name of names) {
    const path = sitePath(name)
    if (name === "404.html") notFound = await readFile(join(distDir, name), "utf8")
    if (!path) continue
    const type = TYPES[name.slice(name.lastIndexOf("."))] ?? "application/octet-stream"
    files.set(path, { body: await readFile(join(distDir, name), "utf8"), type })
  }
  const assets = serveStatic({
    root: distDir,
    onFound: (_path, c) => {
      c.header("cache-control", "public, max-age=31536000, immutable")
    },
  })
  return {
    file: (path) => files.get(path) ?? null,
    notFound,
    assets: (c, next) => (c.req.path.startsWith("/_site/") ? assets(c, next) : next()),
  }
}
