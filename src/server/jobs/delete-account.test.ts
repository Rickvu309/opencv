import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { DEFAULT_STAGE } from "../../domain/apply/stages.ts"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { insertJobs } from "../apply/jobs.ts"
import type { FileStore } from "../coach/attachments.ts"
import { type Database, openDatabase, queryRows } from "../db/client.ts"
import { loginSends, session, user, verification } from "../db/schema/account.ts"
import { files, usageLedger } from "../db/schema/coach.ts"
import { userClock } from "../db/schema/core.ts"
import { papers } from "../db/schema/paper.ts"
import { withUserTx } from "../db/user-tx.ts"
import { logMailer } from "../mail.ts"
import { dispatch } from "../registry/dispatch.ts"
import { deleteAccount, wasDeleted } from "./delete-account.ts"

let database: Database
const linh = UserId.parse("6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d")
const minh = UserId.parse("7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e")
const photoId = "0f1e2d3c-4b5a-4968-8776-655443322110"

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
  for (const [id, email] of [
    [linh, "linh.nguyen@gmail.com"],
    [minh, "minh@example.test"],
  ] as const) {
    await database.db.insert(user).values({
      id,
      name: "Linh Nguyen",
      email,
      image: id === linh ? `/api/account/photo/${photoId}` : null,
      timeZone: "Asia/Ho_Chi_Minh",
    })
    await database.db.insert(userClock).values({ userId: id })
    await run(id, "paper.create", { kind: "cv", title: "Junior Marketing CV" })
  }
  const db = database.db
  await db
    .insert(session)
    .values({ userId: linh, token: "t1", expiresAt: new Date(Date.now() + 1e6) })
  await db.insert(loginSends).values({
    email: "linh.nguyen@gmail.com",
    ip: "127.0.0.1",
    codeHash: "h",
    browserId: "b1",
    sentAt: new Date(),
  })
  await db.insert(files).values({
    id: crypto.randomUUID(),
    userId: linh,
    name: "cv.pdf",
    mediaType: "application/pdf",
    size: 3,
    storageKey: `files/${linh}/cv.pdf`,
  })
  await db.insert(usageLedger).values({
    id: crypto.randomUUID(),
    userId: linh,
    purpose: "coach",
    model: "fake",
    inputTokens: 1,
    outputTokens: 1,
    costMicros: 1,
  })
  const now = systemClock().now
  await withUserTx(db, linh, crypto.randomUUID() as CommandId, (tx) =>
    insertJobs(tx, [
      {
        number: 1,
        stage: DEFAULT_STAGE,
        role: "Marketing intern",
        company: "Lumière",
        createdAt: now,
        stageEnteredAt: now,
        lastActivityAt: now,
      },
    ]),
  )
  await run(linh, "prefs.set", { startPage: "coach" })
  await run(linh, "waitlist.join", { email: "linh.nguyen@gmail.com" })
})
afterAll(() => database.close())

async function run(userId: UserId, name: string, input: unknown) {
  const res = await dispatch(
    database.db,
    name,
    { commandId: crypto.randomUUID(), input },
    { kind: "person", userId },
    systemClock(),
  )
  if (!res.ok) throw new Error(`${name}: ${res.error.code}`)
}

function recordingStore() {
  const deleted: string[] = []
  const store: FileStore = {
    kind: "disk",
    put: async () => undefined,
    get: async () => new Uint8Array(),
    delete: async (key) => {
      deleted.push(key)
    },
  }
  return { store, deleted }
}

async function rowsHolding(userId: UserId) {
  const tables = await queryRows<{ table: string }>(
    database.db,
    sql`select table_name as "table" from information_schema.columns
        where table_schema = 'public' and column_name = 'user_id'`,
  )
  const counts: Record<string, number> = {}
  for (const { table } of tables) {
    const [row] = await queryRows<{ n: number }>(
      database.db,
      sql`select count(*)::int as n from ${sql.identifier(table)} where user_id = ${userId}`,
    )
    counts[table] = row?.n ?? 0
  }
  return counts
}

describe("deleteAccount", () => {
  it("leaves no row with the person's id in any table and deletes their R2 objects", async () => {
    const before = await rowsHolding(linh)
    expect(Object.keys(before).length).toBeGreaterThan(10)
    expect(Object.values(before).reduce((a, b) => a + b, 0)).toBeGreaterThan(8)

    const { store, deleted } = recordingStore()
    const mailer = logMailer(() => undefined)
    const forgotten: string[] = []
    const deps = {
      db: database.db,
      store,
      mailer,
      forget: [async (id: string) => void forgotten.push(id)],
    }
    const current = { token: "t-current", expiresAt: new Date(Date.now() + 1e6) }
    expect(await deleteAccount(deps, linh, current)).toEqual({ deleted: true })

    const after = await rowsHolding(linh)
    expect(Object.entries(after).filter(([, n]) => n > 0)).toEqual([])
    expect(await database.db.select().from(user).where(eq(user.id, linh))).toEqual([])
    expect(await database.db.select().from(loginSends)).toEqual([])
    expect(deleted.sort()).toEqual([`files/${linh}/cv.pdf`, `photos/${linh}/${photoId}`].sort())
    expect(forgotten).toEqual([linh])
    expect(mailer.outbox?.map((m) => m.to)).toEqual(["linh.nguyen@gmail.com"])

    // Another person's data stays.
    expect(await database.db.select().from(papers).where(eq(papers.userId, minh))).toHaveLength(1)
    expect(await database.db.select().from(user).where(eq(user.id, minh))).toHaveLength(1)

    // Every ended session, on this device and others, can still tell its tab why it ended.
    const now = new Date()
    expect(await wasDeleted(database.db, "t1", now)).toBe(true)
    expect(await wasDeleted(database.db, "t-current", now)).toBe(true)
    expect(await wasDeleted(database.db, "t-unknown", now)).toBe(false)
    expect(await wasDeleted(database.db, "t1", new Date(Date.now() + 2e6))).toBe(false)
    const marks = await database.db.select().from(verification)
    expect(marks.map((m) => m.identifier).join()).not.toContain("t1")

    // Safe to repeat: nothing left to delete and no second email.
    expect(await deleteAccount(deps, linh)).toEqual({ deleted: false })
    expect(mailer.outbox).toHaveLength(1)
  })
})
