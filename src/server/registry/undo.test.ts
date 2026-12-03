import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Actor } from "../../domain/change/index.ts"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { papers } from "../db/schema/paper.ts"
import { dispatch } from "./dispatch.ts"

let database: Database
const userId = UserId.parse("5b0f3c1e-8a2d-4f6b-9c1d-2e3f4a5b6c7d")
const person: Actor = { kind: "person", userId }

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

const newId = () => crypto.randomUUID() as CommandId

async function send(name: string, input: unknown) {
  const res = await dispatch(
    database.db,
    name,
    { commandId: newId(), input },
    person,
    systemClock(),
  )
  if (!res.ok) return res
  return { ok: true as const, ...res.value.response }
}

async function create(title: string) {
  const res = await send("paper.create", { kind: "cv", title })
  if (!res.ok) throw new Error(JSON.stringify(res.error))
  return { receiptId: res.receiptId, paperId: (res.result as { paperId: string }).paperId }
}

async function rename(paperId: string, title: string) {
  const res = await send("paper.rename", { paperId, title })
  if (!res.ok) throw new Error(JSON.stringify(res.error))
  return { receiptId: res.receiptId }
}

async function row(paperId: string) {
  const [paper] = await database.db
    .select({ title: papers.title, deletedAt: papers.deletedAt })
    .from(papers)
    .where(eq(papers.id, paperId))
  return paper
}

describe("receipt.undo", () => {
  it("undoes a change after an unrelated field changed", async () => {
    const { paperId } = await create("Lumière")
    const renamed = await rename(paperId, "Lumière Café")
    await send("paper.delete", { paperId })

    const undo = await send("receipt.undo", { receiptId: renamed.receiptId })
    expect(undo.ok).toBe(true)
    expect(await row(paperId)).toMatchObject({ title: "Lumière", deletedAt: expect.any(Date) })
  })

  it("refuses after a second change to the same field (old issue #956)", async () => {
    const { paperId } = await create("Nami Labs")
    const first = await rename(paperId, "second")
    await rename(paperId, "third")

    const undo = await send("receipt.undo", { receiptId: first.receiptId })
    expect(undo).toEqual({
      ok: false,
      error: { code: "changed_since", paths: [`paper[${paperId}].title`] },
    })
    expect(await row(paperId)).toMatchObject({ title: "third" })
  })

  it("retires a created row, and the undo of that undo brings it back", async () => {
    const { paperId, receiptId } = await create("Kite Studio")
    const undo = await send("receipt.undo", { receiptId })
    if (!undo.ok) throw new Error("undo refused")
    expect(await row(paperId)).toMatchObject({ deletedAt: expect.any(Date) })

    const redo = await send("receipt.undo", { receiptId: undo.receiptId })
    expect(redo.ok).toBe(true)
    expect(await row(paperId)).toEqual({ title: "Kite Studio", deletedAt: null })
  })

  it("refuses to retire a created row that changed since", async () => {
    const { paperId, receiptId } = await create("Orchard Pay")
    await rename(paperId, "Orchard Pay referral")
    const undo = await send("receipt.undo", { receiptId })
    expect(undo.ok).toBe(false)
    expect(await row(paperId)).toEqual({ title: "Orchard Pay referral", deletedAt: null })
  })

  it("answers not_found for another person's receipt", async () => {
    const { receiptId } = await create("Lotus Bank")
    const stranger: Actor = {
      kind: "person",
      userId: UserId.parse("9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d"),
    }
    const res = await dispatch(
      database.db,
      "receipt.undo",
      { commandId: newId(), input: { receiptId } },
      stranger,
      systemClock(),
    )
    expect(res).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
