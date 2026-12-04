import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { serveStatic } from "@hono/node-server/serve-static"
import { RESPONSE_ALREADY_SENT } from "@hono/node-server/utils/response"
import type { HttpBindings } from "@hono/node-server"
import type { ViteDevServer } from "vite"
import type { WebHost } from "./app.ts"

export async function prodWeb(distDir: string): Promise<WebHost> {
  const shell = await readFile(join(distDir, "index.html"), "utf8")
  const assets = serveStatic({
    root: distDir,
    onFound: (_path, c) => {
      c.header("cache-control", "public, max-age=31536000, immutable")
    },
  })
  return {
    shell: async () => shell,
    assets: (c, next) => (c.req.path.startsWith("/assets/") ? assets(c, next) : next()),
  }
}

export async function devWeb(): Promise<{ host: WebHost; close(): Promise<void> }> {
  const { createServer } = await import("vite")
  const vite: ViteDevServer = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  })
  const html = join(vite.config.root, "index.html")
  const host: WebHost = {
    shell: async (url) => vite.transformIndexHtml(url, await readFile(html, "utf8")),
    assets: (c, next) =>
      new Promise((resolve) => {
        const { incoming, outgoing } = c.env as HttpBindings
        const sent = () => resolve(RESPONSE_ALREADY_SENT)
        outgoing.once("finish", sent)
        vite.middlewares(incoming, outgoing, () => {
          outgoing.off("finish", sent)
          resolve(next())
        })
      }),
  }
  return { host, close: () => vite.close() }
}
