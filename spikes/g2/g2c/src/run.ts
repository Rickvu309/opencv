import { createHash } from "node:crypto"
import pg from "pg"
import { BUGS, RULES, type Bug, type ClientStats, type Rule } from "./client.ts"
import { DEFAULTS, PROFILES, runSequence, type ProfileName, type Params, type SeqResult } from "./harness.ts"
import { SCHEMA, startServer } from "./server.ts"

export const DEFAULT_DB = "postgres://postgres:postgres@127.0.0.1:54330/postgres"

export type Summary = {
  bug: Bug | null
  rule: Rule
  profile: ProfileName
  seed: number
  sequences: number
  realtime: boolean
  params: { maxLatencyMs: number; cards: number; failureRate: number; pulseLossRate: number }
  postgres: string
  frames: number
  sequencesWithViolations: number
  violationsByKind: Record<string, number>
  firstViolations: { sequence: number; violation: unknown; eventLog: string[] }[]
  totals: ClientStats & { coachMoves: number; userMoves: number }
  digest: string
  elapsedMs: number
}

export async function withDb<T>(fn: (pool: pg.Pool, serverUrl: string) => Promise<T>): Promise<T> {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? DEFAULT_DB, max: 20 })
  await pool.query("DROP TABLE IF EXISTS receipts, cards, boards")
  await pool.query(SCHEMA)
  const { server, url } = await startServer(pool)
  try {
    return await fn(pool, url)
  } finally {
    await new Promise((r) => server.close(r))
    await pool.end()
  }
}

export async function runMany(opts: {
  seed: number
  sequences: number
  bug: Bug | null
  rule: Rule
  profile?: ProfileName
  realtime?: boolean
  concurrency?: number
  tag?: string
}): Promise<Summary> {
  const t0 = performance.now()
  return withDb(async (pool, serverUrl) => {
    const params: Params = {
      serverUrl,
      seed: opts.seed,
      bug: opts.bug,
      rule: opts.rule,
      profile: PROFILES[opts.profile ?? "busy"],
      realtime: Boolean(opts.realtime),
      tag: opts.tag ?? "run",
      ...DEFAULTS,
    }
    const results: SeqResult[] = new Array(opts.sequences)
    const concurrency = opts.concurrency ?? 1
    let next = 0
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (next < opts.sequences) {
          const i = next++
          results[i] = await runSequence(params, i)
        }
      }),
    )
    const totals = {
      snapshotsApplied: 0,
      snapshotsDroppedPending: 0,
      snapshotsDroppedStale: 0,
      gapAcks: 0,
      gapRefetches: 0,
      failures: 0,
      dropRefetches: 0,
      coachMoves: 0,
      userMoves: 0,
    }
    const byKind: Record<string, number> = {}
    const digest = createHash("sha256")
    let frames = 0
    let bad = 0
    const first: Summary["firstViolations"] = []
    for (const r of results) {
      frames += r.frames
      digest.update(r.digest)
      for (const k of Object.keys(r.stats) as (keyof ClientStats)[]) totals[k] += r.stats[k]
      totals.coachMoves += r.coachMoves
      totals.userMoves += r.userMoves
      if (r.violations.length > 0) {
        bad++
        for (const v of r.violations) byKind[v.kind] = (byKind[v.kind] ?? 0) + 1
        if (first.length < 3) first.push({ sequence: r.index, violation: r.violations[0], eventLog: r.log })
      }
    }
    const pgv = (await pool.query<{ version: string }>("SELECT version()")).rows[0].version
    return {
      bug: opts.bug,
      rule: opts.rule,
      profile: opts.profile ?? "busy",
      seed: opts.seed,
      sequences: opts.sequences,
      realtime: params.realtime,
      params: {
        maxLatencyMs: params.maxLatencyMs,
        cards: params.cards,
        failureRate: params.failureRate,
        pulseLossRate: params.pulseLossRate,
      },
      postgres: pgv,
      frames,
      sequencesWithViolations: bad,
      violationsByKind: byKind,
      firstViolations: first,
      totals,
      digest: digest.digest("hex"),
      elapsedMs: Math.round(performance.now() - t0),
    }
  })
}

export { BUGS, RULES }
