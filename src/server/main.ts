import { fileURLToPath } from "node:url"
import { serve } from "@hono/node-server"
import { createApp } from "./app.ts"
import { startQuietSweep } from "./apply/sweep.ts"
import { createAuth } from "./auth.ts"
import { anthropicClient } from "./coach/anthropic.ts"
import { diskStore, r2Store } from "./coach/attachments.ts"
import { fakeClient } from "./coach/fake.ts"
import { buildCatalog } from "./coach/tools.ts"
import { renderJobs } from "./jobs/render.ts"
import { openDatabase } from "./db/client.ts"
import { parseEnv, servesDevRoutes } from "./env.ts"
import { logMailer, resendMailer } from "./mail.ts"
import { startCoachRecovery } from "./jobs/coach.ts"
import { startPurge } from "./jobs/purge.ts"
import { createObservability } from "./observability.ts"
import { startPulseHub } from "./pulse.ts"
import { loadSite } from "./site.ts"
import { devWeb, prodWeb } from "./web.ts"

const env = parseEnv(process.env)
const observability = createObservability({
  ...env,
  RELEASE: env.RAILWAY_GIT_COMMIT_SHA,
})
const production = env.NODE_ENV === "production"

const database = openDatabase({
  url: env.DATABASE_URL,
  pgliteDir: production ? undefined : ".data/pglite",
})
console.log(`database: ${database.kind}`)

const { applied } = await database.migrate()
console.log(applied === 0 ? "migrations: up to date" : `migrations: applied ${applied}`)

const pulses = await startPulseHub(database)
const stopSweep = env.DATABASE_URL ? await startQuietSweep(env.DATABASE_URL, database.db) : null

const mailer =
  env.MAIL_TRANSPORT === "resend" && env.RESEND_API_KEY
    ? resendMailer(env.RESEND_API_KEY, env.MAIL_FROM)
    : logMailer()
if (env.MOCK_OIDC) console.warn("MOCK_OIDC is on: Continue with Google opens the mock provider")
const auth = createAuth({
  db: database.db,
  mailer,
  appUrl: env.APP_URL ?? `http://localhost:${env.PORT}`,
  secret: env.AUTH_SECRET,
  google:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
      : undefined,
  mockOidc: env.MOCK_OIDC,
  devRoutes: servesDevRoutes(env),
  trustProxy: env.TRUST_PROXY,
})

const model = observability.observeModel(
  env.COACH_RUNTIME === "anthropic" && env.ANTHROPIC_API_KEY
    ? anthropicClient(env.ANTHROPIC_API_KEY)
    : fakeClient(),
)
console.log(`model runtime: ${model.runtime}`)

const catalog = buildCatalog()
const store =
  env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET
    ? r2Store({
        accountId: env.R2_ACCOUNT_ID,
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
        bucket: env.R2_BUCKET,
      })
    : diskStore(".data/files")
console.log(`coach: ${catalog.size} tools, files in ${store.kind}`)
const renders = renderJobs()
const stopCoach = await startCoachRecovery(env.DATABASE_URL, {
  db: database.db,
  model,
  catalog,
  store,
  renders,
})

const stopPurge = await startPurge(env.DATABASE_URL, database.db)

const dev = production ? null : await devWeb()
const web = dev?.host ?? (await prodWeb(fileURLToPath(new URL("../../dist/web", import.meta.url))))
const site = await loadSite(fileURLToPath(new URL("../../dist/site", import.meta.url)), {
  required: production,
})
const app = createApp({
  web,
  renders,
  site,
  session: auth.sessionTarget,
  auth: auth.routes,
  api: {
    db: database.db,
    pulses,
    identify: auth.identify,
    track: (userId, event, properties) => observability.track(userId, event, properties),
  },
  model,
  coach: { catalog, store, renders },
  account: { better: auth.better, mailer, store },
  dev: !production,
  seedRoutes: env.DEPLOY_ENV === "local" || env.DEPLOY_ENV === "preview",
  observability,
})

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`listening on :${info.port}`)
})

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  server.close()
  await dev?.close()
  await stopSweep?.()
  await stopCoach()
  await stopPurge()
  await pulses.close()
  await renders.close()
  await database.close()
  process.exit(0)
}
process.on("SIGTERM", () => void stop())
process.on("SIGINT", () => void stop())
