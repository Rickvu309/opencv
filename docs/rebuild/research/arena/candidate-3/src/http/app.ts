import { Hono, type Context } from "hono"
import type { ActorOf, Ctx } from "../kernel/ctx"
import type { CommandId, PaperId, RunId } from "../kernel/ids"
import type { InputOf } from "../kernel/surface"
import type { Modules } from "../compose"
import type { PersonBoard } from "../apply"
import { applyContracts, type ApplyContracts, type ApplyKey } from "../apply/shared"
import { APP_PREFIXES } from "../site/shared"

type PersonCtx = Ctx<ActorOf<"person">>

/**
 * THIN ADAPTER. Parse -> call one facade method -> map the result. No domain rule lives here:
 * if a route needs an `if` about jobs or Papers, that `if` belongs in the facade.
 */
export function buildApp(m: Modules): Hono {
  const app = new Hono()

  // 1. One origin. The old app host is a redirect, not a second deployment.
  app.use("*", async (c, next) => {
    const to = m.site.canonicalHost(c.req.header("host") ?? "", new URL(c.req.url).pathname + new URL(c.req.url).search)
    return to ? c.redirect(to, 301) : next()
  })

  app.get("/health", (c) => c.text("ok"))

  // 2. API. Auth once, then each route is parse -> facade.
  const api = new Hono<{ Variables: { ctx: PersonCtx } }>()
  api.use("*", async (c, next) => {
    const visitor = await m.account.visitor(c.req.raw.headers)
    if (!visitor) return c.json({ error: "unauthenticated" }, 401)
    c.set("ctx", m.account.ctxFor(visitor))
    return next()
  })
  mountApply(api, m)
  api.get("/paper/:id/steps", async (c) => {
    const doc = await m.paper.open(c.var.ctx, c.req.param("id") as PaperId)
    if (!doc) return c.json({ error: "not_found" }, 404)
    return c.json(await doc.steps.since(c.req.query("clientId") as never, Number(c.req.query("since")) as never))
  })
  api.post("/paper/:id/steps", async (c) => {
    const doc = await m.paper.open(c.var.ctx, c.req.param("id") as PaperId)
    if (!doc) return c.json({ error: "not_found" }, 404)
    const out = await doc.steps.append(await c.req.json())
    return c.json(out, out.ok ? 200 : 409)
  })
  api.post("/coach/runs/:id/undo", async (c) => c.json(await m.coach.open(c.var.ctx).undoRun(c.req.param("id") as RunId)))
  api.all("*", (c) => c.json({ error: "not_found" }, 404))
  app.route("/api", api)

  // 3. Public site. `/` is the only path whose answer depends on the cookie.
  app.get("/", async (c) => {
    const visitor = await m.account.visitor(c.req.raw.headers)
    const d = m.site.entry(visitor?.settings ?? null, new URL(c.req.url).searchParams)
    if (d.kind === "redirect") return c.redirect(d.to, d.status)
    return sitePage(c, m, "/", "private")
  })
  app.get("/sitemap.xml", (c) => c.body(m.site.seo.sitemap(), 200, { "content-type": "application/xml" }))
  app.get("/robots.txt", (c) => c.body(m.site.seo.robots(), 200, { "content-type": "text/plain" }))

  // 4. SPA shell for app prefixes only. Signed-out hits go to /login?next= before any HTML ships.
  for (const prefix of APP_PREFIXES) {
    app.get(`${prefix}/*`, (c) => c.text("not implemented"))
    app.get(prefix, (c) => c.text("not implemented"))
  }

  // 5. Everything else: legacy redirect, prerendered page, or the real 404. Never the SPA.
  app.get("*", (c) => {
    const u = new URL(c.req.url)
    const legacy = m.site.legacy(u.pathname + u.search)
    if (legacy) return c.redirect(legacy.to, legacy.status)
    return sitePage(c, m, u.pathname, "public")
  })
  return app
}

function sitePage(c: Context, m: Modules, path: string, cache: "public" | "private"): Response {
  const hit = m.site.page(path)
  if (hit.kind === "miss") return c.text("not found", 404)
  const cc = cache === "private" || hit.cache === "private" ? "private, no-cache" : "public, s-maxage=3600, stale-while-revalidate=86400"
  return c.html(hit.body, hit.status, { "cache-control": cc })
}

/**
 * One POST per Apply contract. The route list is `Object.keys(applyContracts)`, and the facade
 * method for each key is proven to exist by SameKeys in apply/board.ts: no hand-synced list.
 */
function mountApply(api: Hono<{ Variables: { ctx: PersonCtx } }>, m: Modules): void {
  for (const name of Object.keys(applyContracts) as ApplyKey[]) {
    api.post(`/apply/${name}`, async (c) => {
      const key = c.req.header("idempotency-key")
      if (!key) return c.json({ error: "idempotency_key_required" }, 400)
      const parsed = applyContracts[name].input.safeParse(await c.req.json())
      if (!parsed.success) return c.json({ error: "invalid", issues: parsed.error.issues }, 422)
      const out = await writer(m.apply.open(c.var.ctx), name)(key as CommandId, parsed.data as never)
      return c.json(out)
    })
  }
  api.get("/apply/board", async (c) => c.json(await m.apply.open(c.var.ctx).peek()))
  // POST because it may write (sweep). Page load calls this once; refetches use GET /apply/board.
  api.post("/apply/board/open", async (c) => c.json(await m.apply.open(c.var.ctx).open()))
}

function writer<K extends ApplyKey>(board: PersonBoard, name: K): (key: CommandId, input: InputOf<ApplyContracts[K]>) => Promise<unknown> {
  return board[name] as never // the single cast; K-indexed and checked by SameKeys
}
