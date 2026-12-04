import { describe, expect, it } from "vitest"
import type { Note } from "../../domain/demo/note.ts"
import { CommandId, UserId, idSourceFor } from "../../domain/ids.ts"
import { type Optimistic, optimisticData } from "./use-command.ts"

const userId = UserId.parse("4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a")
const notes: Optimistic<"note.set", Note[]> = {
  queryKey: ["notes"],
  slice: (data, input) => new Map(data.filter((n) => n.id === input.noteId).map((n) => [n.id, n])),
  merge: (data, next) => [...data.filter((n) => !next.has(n.id)), ...next.values()],
}

describe("optimisticData", () => {
  it("creates the row with the id the server will create", () => {
    const commandId = CommandId.parse("6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c")
    const next = optimisticData("note.set", [], { title: "Lumière" }, commandId, userId, notes)
    expect(next).toEqual([
      {
        id: idSourceFor(commandId).next(),
        version: 0,
        deletedAt: null,
        title: "Lumière",
        text: "",
      },
    ])
  })

  it("leaves the cache alone when the command refuses", () => {
    const commandId = CommandId.parse("7a8b9c0d-1e2f-4a3b-9c4d-5e6f7a8b9c0d")
    const data: Note[] = []
    expect(
      optimisticData(
        "note.set",
        data,
        { noteId: crypto.randomUUID() as Note["id"], text: "x" },
        commandId,
        userId,
        notes,
      ),
    ).toBe(data)
  })
})
