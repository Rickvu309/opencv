import { fileURLToPath } from "node:url"
import { serve } from "@hono/node-server"
import { createApp } from "./app.ts"
import { openDatabase } from "./db/client.ts"
import { parseEnv } from "./env.ts"
import { devWeb, prodWeb } from "./web.ts"

const env = parseEnv(process.env)
const production = env.NODE_ENV === "production"

const database = openDatabase({
  url: env.DATABASE_URL,
  pgliteDir: production ? undefined : ".data/pglite",
})
console.log(`database: ${database.kind}`)

const { applied } = await database.migrate()
console.log(applied === 0 ? "migrations: up to date" : `migrations: applied ${applied}`)

const dev = production ? null : await devWeb()
const web = dev?.host ?? (await prodWeb(fileURLToPath(new URL("../../dist/web", import.meta.url))))
const app = createApp({ web, dev: !production })

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`listening on :${info.port}`)
})

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  server.close()
  await dev?.close()
  await database.close()
  process.exit(0)
}
process.on("SIGTERM", () => void stop())
process.on("SIGINT", () => void stop())
