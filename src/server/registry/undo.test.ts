import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Actor } from "../../domain/change/index.ts"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { dispatch, dispatchRead } from "./dispatch.ts"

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

async function noteSet(input: Record<string, string>) {
  const res = await send("note.set", input)
  if (!res.ok) throw new Error(JSON.stringify(res.error))
  return { receiptId: res.receiptId, noteId: (res.result as { noteId: string }).noteId }
}

async function readNote(noteId: string) {
  const res = await dispatchRead(database.db, "note.get", { input: { noteId } }, userId)
  return res.ok ? res.value : res.error
}

describe("receipt.undo", () => {
  it("undoes a change after an unrelated field changed", async () => {
    const { noteId } = await noteSet({ title: "Lumière", text: "Ask about the start date" })
    const rename = await noteSet({ noteId, title: "Lumière Café" })
    await noteSet({ noteId, text: "Start date is 5 January" })

    const undo = await send("receipt.undo", { receiptId: rename.receiptId })
    expect(undo.ok).toBe(true)
    expect(await readNote(noteId)).toMatchObject({
      title: "Lumière",
      text: "Start date is 5 January",
    })
  })

  it("refuses after a second change to the same field (old issue #956)", async () => {
    const { noteId } = await noteSet({ title: "Nami Labs", text: "first" })
    const first = await noteSet({ noteId, text: "second" })
    await noteSet({ noteId, text: "third" })

    const undo = await send("receipt.undo", { receiptId: first.receiptId })
    expect(undo).toEqual({
      ok: false,
      error: { code: "changed_since", paths: [`note[${noteId}].text`] },
    })
    expect(await readNote(noteId)).toMatchObject({ text: "third" })
  })

  it("retires a created row, and the undo of that undo brings it back", async () => {
    const { noteId, receiptId } = await noteSet({ title: "Kite Studio" })
    const undo = await send("receipt.undo", { receiptId })
    if (!undo.ok) throw new Error("undo refused")
    expect(await readNote(noteId)).toEqual({ code: "not_found" })

    const redo = await send("receipt.undo", { receiptId: undo.receiptId })
    expect(redo.ok).toBe(true)
    expect(await readNote(noteId)).toMatchObject({ title: "Kite Studio" })
  })

  it("refuses to retire a created row that changed since", async () => {
    const { noteId, receiptId } = await noteSet({ title: "Orchard Pay" })
    await noteSet({ noteId, text: "Referral from Linh" })
    const undo = await send("receipt.undo", { receiptId })
    expect(undo.ok).toBe(false)
    expect(await readNote(noteId)).toMatchObject({ text: "Referral from Linh" })
  })

  it("answers not_found for another person's receipt", async () => {
    const { receiptId } = await noteSet({ title: "Lotus Bank" })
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
