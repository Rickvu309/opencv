import { mkdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres"
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator"
import { drizzle as drizzlePglite } from "drizzle-orm/pglite"
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"
import { type SQL, sql } from "drizzle-orm"
import pg from "pg"

export type Db = PgDatabase<PgQueryResultHKT>

export type Database = {
  kind: "pglite" | "postgres"
  db: Db
  migrate(): Promise<{ applied: number }>
  /** Runs `onPayload` for every NOTIFY on `channel`. Resolves to a function that stops listening. */
  listen(channel: string, onPayload: (payload: string) => void): Promise<() => Promise<void>>
  close(): Promise<void>
}

export type OpenOptions = {
  url?: string
  pgliteDir?: string
}

const MIGRATIONS_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url))
const LOCK_KEY = sql`hashtext('opencv:migrate')`

export async function queryRows<T>(db: Db, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as unknown as { rows: T[] }
  return result.rows
}

async function appliedCount(db: Db): Promise<number> {
  const [table] = await queryRows<{ present: boolean }>(
    db,
    sql`select to_regclass('drizzle.__drizzle_migrations') is not null as present`,
  )
  if (!table?.present) return 0
  const [count] = await queryRows<{ n: number }>(
    db,
    sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
  )
  return count?.n ?? 0
}

/**
 * A stuck statement or lock wait fails its request instead of holding a connection forever.
 * Migrations clear these on their own session.
 */
export function poolConfig(url: string): pg.PoolConfig {
  return {
    connectionString: url,
    statement_timeout: 30_000,
    lock_timeout: 10_000,
    idle_in_transaction_session_timeout: 60_000,
  }
}

export function openDatabase({ url, pgliteDir }: OpenOptions = {}): Database {
  if (!url) {
    if (pgliteDir) mkdirSync(pgliteDir, { recursive: true })
    const client = new PGlite(pgliteDir)
    const db = drizzlePglite(client)
    return {
      kind: "pglite",
      db,
      async migrate() {
        const before = await appliedCount(db)
        await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER })
        return { applied: (await appliedCount(db)) - before }
      },
      listen: (channel, onPayload) => client.listen(channel, onPayload),
      close: () => client.close(),
    }
  }

  const pool = new pg.Pool(poolConfig(url))
  const db = drizzlePg(pool)
  return {
    kind: "postgres",
    db,
    async migrate() {
      const session = await pool.connect()
      try {
        const locked = drizzlePg(session)
        await locked.execute(sql`set statement_timeout = 0; set lock_timeout = 0`)
        await locked.execute(sql`select pg_advisory_lock(${LOCK_KEY})`)
        try {
          const before = await appliedCount(locked)
          await migratePg(locked, { migrationsFolder: MIGRATIONS_FOLDER })
          return { applied: (await appliedCount(locked)) - before }
        } finally {
          await locked.execute(sql`select pg_advisory_unlock(${LOCK_KEY})`)
        }
      } finally {
        session.release()
      }
    },
    listen: (channel, onPayload) => listenPostgres(url, channel, onPayload),
    close: () => pool.end(),
  }
}

const RECONNECT_MS = 1000

/** A dedicated connection, outside the pool, that reconnects after it drops. */
async function listenPostgres(
  url: string,
  channel: string,
  onPayload: (payload: string) => void,
): Promise<() => Promise<void>> {
  let stopped = false
  let client: pg.Client | null = null
  let retry: ReturnType<typeof setTimeout> | undefined

  const connect = async () => {
    const next = new pg.Client({ connectionString: url })
    next.on("notification", (message) => {
      if (message.channel === channel && message.payload !== undefined) onPayload(message.payload)
    })
    next.on("error", (error) => {
      console.error(`listen ${channel}: ${error.message}`)
      void next.end().catch(() => undefined)
      if (!stopped) retry = setTimeout(() => void connect().catch(scheduleRetry), RECONNECT_MS)
    })
    await next.connect()
    await next.query(`LISTEN ${next.escapeIdentifier(channel)}`)
    client = next
  }
  const scheduleRetry = (error: Error) => {
    console.error(`listen ${channel}: ${error.message}`)
    if (!stopped) retry = setTimeout(() => void connect().catch(scheduleRetry), RECONNECT_MS)
  }

  await connect()
  return async () => {
    stopped = true
    clearTimeout(retry)
    await client?.end()
  }
}
