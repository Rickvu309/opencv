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
      close: () => client.close(),
    }
  }

  const pool = new pg.Pool({ connectionString: url })
  const db = drizzlePg(pool)
  return {
    kind: "postgres",
    db,
    async migrate() {
      const session = await pool.connect()
      try {
        const locked = drizzlePg(session)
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
    close: () => pool.end(),
  }
}
