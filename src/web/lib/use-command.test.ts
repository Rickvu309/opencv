import { describe, expect, it } from "vitest"
import { CommandId, UserId, idSourceFor } from "../../domain/ids.ts"
import type { PaperId } from "../../domain/paper/ids.ts"
import type { Paper } from "../../domain/paper/paper.ts"
import { type Optimistic, optimisticData } from "./use-command.ts"

const userId = UserId.parse("4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a")
const slice = (data: Paper[], id?: string) =>
  new Map(data.filter((p) => p.id === id).map((p) => [p.id, p]))
const merge = (data: Paper[], next: ReadonlyMap<string, Paper>) => [
  ...data.filter((p) => !next.has(p.id)),
  ...next.values(),
]
const created: Optimistic<"paper.create", Paper[]> = {
  queryKey: ["papers"],
  slice: (data) => slice(data),
  merge,
}
const renamed: Optimistic<"paper.rename", Paper[]> = {
  queryKey: ["papers"],
  slice: (data, input) => slice(data, input.paperId),
  merge,
}

describe("optimisticData", () => {
  it("creates the row with the id the server will create", () => {
    const commandId = CommandId.parse("6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c")
    const next = optimisticData(
      "paper.create",
      [],
      { kind: "cv", title: "Lumière" },
      commandId,
      userId,
      created,
    )
    expect(next).toMatchObject([
      { id: idSourceFor(commandId).next(), version: 0, deletedAt: null, title: "Lumière" },
    ])
  })

  it("leaves the cache alone when the command refuses", () => {
    const commandId = CommandId.parse("7a8b9c0d-1e2f-4a3b-9c4d-5e6f7a8b9c0d")
    const data: Paper[] = []
    expect(
      optimisticData(
        "paper.rename",
        data,
        { paperId: crypto.randomUUID() as PaperId, title: "x" },
        commandId,
        userId,
        renamed,
      ),
    ).toBe(data)
  })
})
