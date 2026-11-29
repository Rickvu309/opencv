import { sql } from "drizzle-orm"
import { afterEach, describe, expect, it } from "vitest"
import { type Database, openDatabase, queryRows } from "./client.ts"

let database: Database | undefined

afterEach(async () => {
  await database?.close()
  database = undefined
})

describe("openDatabase on PGlite", () => {
  it("applies migrations once and is idempotent on a second run", async () => {
    database = openDatabase()
    expect(database.kind).toBe("pglite")

    const first = await database.migrate()
    expect(first.applied).toBeGreaterThan(0)

    const second = await database.migrate()
    expect(second.applied).toBe(0)

    const [row] = await queryRows<{ n: number }>(
      database.db,
      sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
    )
    expect(row?.n).toBe(first.applied)
  })
})
