import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { APP_PREFIXES } from "../domain/routes.ts"
import { type ApiDeps, registryRoutes } from "./registry/http.ts"
import { securityHeaders } from "./security.ts"

export type WebHost = {
  shell(url: string): Promise<string>
  assets: MiddlewareHandler
}

export type AppOptions = {
  web: WebHost
  api?: ApiDeps
  dev?: boolean
}

const NOT_FOUND_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Not found</title></head><body><h1>Not found</h1></body></html>'

export function createApp({ web, api, dev = false }: AppOptions): Hono {
  const app = new Hono()

  app.use(securityHeaders({ dev }))

  app.get("/health", (c) => c.text("ok"))
  if (api) app.route("/api", registryRoutes(api))
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404))

  app.get("/", async (c) => c.html(await web.shell(c.req.url)))
  for (const prefix of APP_PREFIXES) {
    const serveShell = async (c: Parameters<MiddlewareHandler>[0]) => {
      c.header("x-robots-tag", "noindex")
      return c.html(await web.shell(c.req.url))
    }
    app.get(prefix, serveShell)
    app.get(`${prefix}/*`, serveShell)
  }

  app.use(web.assets)
  app.notFound((c) => c.html(NOT_FOUND_HTML, 404))

  return app
}
