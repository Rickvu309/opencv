import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { type Database, openDatabase, poolConfig } from "./client.ts"
import { LineFull, MAX_IN_LINE, withUserTx } from "./user-tx.ts"

let database: Database
beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

const linh = UserId.parse("1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b")
const other = UserId.parse("2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d")
const newId = () => crypto.randomUUID() as CommandId

describe("one person's line", () => {
  it("refuses one person's writes past the cap and still takes other people's and later ones", async () => {
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const held = withUserTx(database.db, linh, newId(), () => gate)
    const queued = Array.from({ length: MAX_IN_LINE - 1 }, () =>
      withUserTx(database.db, linh, newId(), async () => "ran"),
    )
    await expect(withUserTx(database.db, linh, newId(), async () => "ran")).rejects.toBeInstanceOf(
      LineFull,
    )
    // PGlite has one connection, so another person's write is checked against the full line
    // without waiting on it: the line refuses only this person.
    const others = withUserTx(database.db, other, newId(), async () => "other")
    release()
    expect(await others).toBe("other")
    await held
    expect(await Promise.all(queued)).toEqual(Array(MAX_IN_LINE - 1).fill("ran"))
    expect(await withUserTx(database.db, linh, newId(), async () => "later")).toBe("later")
  })
})

describe("pool", () => {
  it("times out stuck statements and lock waits", () => {
    expect(poolConfig("postgres://x")).toMatchObject({
      statement_timeout: 30_000,
      lock_timeout: 10_000,
    })
  })
})
