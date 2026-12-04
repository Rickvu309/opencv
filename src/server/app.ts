import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { compress } from "hono/compress"
import { HTTPException } from "hono/http-exception"
import { LineFull } from "./db/user-tx.ts"
import { APP_PREFIXES } from "../domain/routes.ts"
import { favoritesRoutes } from "./account/favorites.ts"
import { type AccountDeps, accountRoutes } from "./account/settings.ts"
import { captureRoutes } from "./apply/capture/capture.ts"
import { devJobRoutes } from "./apply/jobs.ts"
import { boardRoutes } from "./apply/read.ts"
import type { ModelClient } from "./coach/anthropic.ts"
import { coachRoutes } from "./coach/http.ts"
import type { CoachDeps } from "./coach/run.ts"
import type { RenderJobs } from "./jobs/render.ts"
import { coachOpRoutes } from "./paper/coach-ops.ts"
import { importRoutes } from "./paper/import.ts"
import { paperRoutes } from "./paper/papers.ts"
import { type ApiDeps, registryRoutes } from "./registry/http.ts"
import { securityHeaders } from "./security.ts"
import type { Observability } from "./observability.ts"
import {
  canonicalHost,
  EMPTY_SITE,
  type SessionTarget,
  type SiteHost,
  sitePages,
  siteRoutes,
} from "./site.ts"

export type WebHost = {
  shell(url: string): Promise<string>
  assets: MiddlewareHandler
}

export type AppOptions = {
  web: WebHost
  api?: ApiDeps
  /** Log-in, session and first-run routes, mounted under /api. */
  auth?: Hono
  /** PDF and fit renders. Without it, PDF and fit answer 503. */
  renders?: RenderJobs
  /** The prerendered site. Without it, every site path is a 404. */
  site?: SiteHost
  /** Sends a logged-in person on `/` and `/login` to their start page. */
  session?: SessionTarget
  dev?: boolean
  /** The model behind job capture and the Coach, real or fake. */
  model?: ModelClient
  /** The Coach's tools and file store. Mounted with `api` and `model`. */
  coach?: Omit<CoachDeps, "db" | "model">
  /** Settings: the account, preferences, the Waitlist, export and delete. Mounted with `api`. */
  account?: Omit<AccountDeps, keyof ApiDeps | "renders">
  /** Mounts the fixture routes `pnpm seed` writes through. Never in staging or production. */
  seedRoutes?: boolean
  observability?: Observability
}

const notFoundPage = (lang: string, words: string) =>
  `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${words}</title></head><body><h1>${words}</h1></body></html>`

const NOT_FOUND_HTML = {
  en: notFoundPage("en", "Not found"),
  vi: notFoundPage("vi", "Không tìm thấy"),
}

/**
 * The browser's language rule from `web/i18n/locale.ts`, read from Accept-Language: the first
 * language opencv speaks, else English. A Language setting lives in the browser, out of reach here.
 */
export function notFoundLocale(acceptLanguage: string | undefined): keyof typeof NOT_FOUND_HTML {
  const tags = (acceptLanguage ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";")
      const q = params.map((p) => /^\s*q=([\d.]+)/.exec(p)?.[1]).find(Boolean)
      return { base: tag.toLowerCase().split("-")[0], q: q === undefined ? 1 : Number(q) }
    })
    .filter((t) => t.q > 0)
    .sort((a, b) => b.q - a.q)
  const first = tags.find((t) => t.base === "vi" || t.base === "en")
  return first?.base === "vi" ? "vi" : "en"
}

export function createApp({
  web,
  api,
  auth,
  renders,
  model,
  coach,
  account,
  site = EMPTY_SITE,
  session,
  dev = false,
  seedRoutes = false,
  observability,
}: AppOptions): Hono {
  const app = new Hono()

  app.use(securityHeaders({ dev }))
  app.use(canonicalHost)
  // Pages and static files only. API responses mix secrets with request input, which
  // compression can leak (BREACH).
  const gzip = compress()
  app.use((c, next) => (c.req.path.startsWith("/api/") ? next() : gzip(c, next)))

  app.get("/health", (c) => c.text("ok"))
  if (auth) app.route("/api", auth)
  if (api) app.route("/api", boardRoutes(api))
  if (api && seedRoutes) app.route("/api", devJobRoutes(api))
  if (api) app.route("/api", registryRoutes(api))
  if (api) app.route("/api", favoritesRoutes(api))
  if (api && account) app.route("/api", accountRoutes({ ...api, ...account, renders }))
  if (api) app.route("/api", paperRoutes(api, renders))
  if (api) app.route("/api", coachOpRoutes(api))
  if (api && model) app.route("/api", captureRoutes({ ...api, model }))
  if (api && model) app.route("/api", importRoutes({ ...api, model }))
  if (api && model && coach) {
    app.route("/api", coachRoutes({ ...api, ...coach, model }, { devRoutes: seedRoutes }))
  }
  if (seedRoutes) {
    // Lane 6 throws here to prove an error reaches Sentry with no email or name in it.
    app.post("/api/dev/throw", () => {
      throw new Error("lane probe for linh.nguyen@example.test, Nguyễn Thị Linh, 0912 345 678")
    })
  }
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404))

  app.route("/", siteRoutes(site, session))
  for (const prefix of APP_PREFIXES) {
    const serveShell = async (c: Parameters<MiddlewareHandler>[0]) => {
      c.header("x-robots-tag", "noindex")
      return c.html(await web.shell(c.req.url))
    }
    app.get(prefix, serveShell)
    app.get(`${prefix}/*`, serveShell)
  }

  app.use(sitePages(site))
  app.use(web.assets)
  app.notFound((c) => {
    c.header("vary", "accept-language", { append: true })
    const locale = notFoundLocale(c.req.header("accept-language"))
    // The site's 404 page is English; a Vietnamese browser keeps the Vietnamese page.
    if (locale === "en" && site !== EMPTY_SITE) return c.html(site.notFound, 404)
    return c.html(NOT_FOUND_HTML[locale], 404)
  })
  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse()
    // A burst past one person's write line, from any route that writes through withUserTx.
    if (error instanceof LineFull) return c.json({ code: "too_fast", retryAfterMs: 1000 }, 429)
    console.error(`${c.req.method} ${c.req.path} failed: ${errorLabel(error)}`)
    observability?.captureException(error, { method: c.req.method, route: c.req.routePath })
    return c.json({ error: "internal" }, 500)
  })

  return app
}

/** Names the error without its message: a failed query's message carries its params, which hold user content. */
function errorLabel(error: Error): string {
  const cause = error.cause as { code?: unknown } | undefined
  return typeof cause?.code === "string" ? `${error.name} (${cause.code})` : error.name
}
