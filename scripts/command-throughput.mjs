// Many-user throughput of the command dispatcher on one Node process against real Postgres.
// Usage: DATABASE_URL=postgres://... node scripts/command-throughput.mjs [people] [commandsEach]
// Prints JSON and exits 1 when commands per CPU-second falls under FLOOR_PER_CORE.
import { openDatabase } from "../src/server/db/client.ts"
import { dispatch } from "../src/server/registry/dispatch.ts"
import { systemClock } from "../src/domain/time.ts"

/** Commands per second one replica core must sustain. Set from the 2026-12-03 run on cam. */
const FLOOR_PER_CORE = Number(process.env.FLOOR_PER_CORE ?? 150)
const people = Number(process.argv[2] ?? 200)
const each = Number(process.argv[3] ?? 10)

const url = process.env.DATABASE_URL
if (!url) throw new Error("DATABASE_URL is required")
const database = openDatabase({ url })
await database.migrate()

const users = Array.from({ length: people }, () => crypto.randomUUID())
const send = (userId, i) =>
  dispatch(
    database.db,
    i % 2 ? "job.add" : "paper.create",
    {
      commandId: crypto.randomUUID(),
      input:
        i % 2
          ? { jobs: [{ role: `Role ${i}`, company: "Lumière", deadline: null, url: null }] }
          : { kind: "cv", title: `CV ${i}` },
    },
    { kind: "person", userId },
    systemClock(),
  )

// Warm up: each person's clock row and the statement plans.
await Promise.all(users.map((u) => send(u, 0)))

const cpu = process.cpuUsage()
const started = performance.now()
let refused = 0
await Promise.all(
  users.map(async (u) => {
    for (let i = 1; i <= each; i++) if (!(await send(u, i)).ok) refused++
  }),
)
const wallS = (performance.now() - started) / 1000
const used = process.cpuUsage(cpu)
const cpuS = (used.user + used.system) / 1e6
const commands = people * each
const result = {
  people,
  commands,
  refused,
  wallSeconds: +wallS.toFixed(2),
  commandsPerSecond: Math.round(commands / wallS),
  cpuMsPerCommand: +((cpuS * 1000) / commands).toFixed(2),
  commandsPerCpuSecond: Math.round(commands / cpuS),
  floorPerCore: FLOOR_PER_CORE,
}
console.log(JSON.stringify(result))
await database.close()
process.exit(result.commandsPerCpuSecond >= FLOOR_PER_CORE && refused === 0 ? 0 : 1)
