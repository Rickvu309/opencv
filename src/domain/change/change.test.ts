import { describe, expect, it } from "vitest"
import type { Instant } from "../time.ts"
import { DEFAULT_ZONE, clockAt } from "../time.ts"
import type { AggregateKind, Json } from "./define.ts"
import { type FieldChange, diffFields } from "./diff.ts"
import {
  type AggregateRow,
  ABSENT,
  defineAggregate,
  diffRow,
  planUndo,
  readPath,
  writePaths,
} from "./index.ts"

type Step = { readonly id: string; readonly text: string; readonly done: boolean }
type Job = AggregateRow & {
  readonly stage: string
  readonly closure: { readonly reason: string } | null
  readonly steps: readonly Step[]
  readonly lastActivityAt: string
}

const jobs = defineAggregate<Job>({ name: "job", keyed: ["steps"], volatile: ["lastActivityAt"] })
const clock = clockAt("2026-11-30T03:00:00.000Z" as Instant, DEFAULT_ZONE)

const base: Job = {
  id: "job1",
  version: 3,
  deletedAt: null,
  stage: "maybe",
  closure: null,
  lastActivityAt: "2026-11-01T00:00:00.000Z",
  steps: [
    { id: "st1", text: "Send the application", done: false },
    { id: "st2", text: "Follow up", done: false },
  ],
}

describe("diffRow", () => {
  it("paths keyed children by id and leaves volatile columns out", () => {
    const after: Job = {
      ...base,
      version: 4,
      lastActivityAt: "2026-11-30T00:00:00.000Z",
      steps: [
        { id: "st2", text: "Follow up", done: true },
        { id: "st1", text: "Send the application", done: false },
      ],
    }
    expect(diffRow(jobs, base, after)?.change).toEqual({
      kind: "updated",
      fields: [{ path: "steps[st2].done", before: false, after: true }],
    })
  })

  it("records an added step as created from ABSENT and writes it back", () => {
    const step = { id: "st3", text: "Research the company", done: false }
    const after: Job = { ...base, steps: [...base.steps, step] }
    const touched = diffRow(jobs, base, after)
    expect(touched?.change).toEqual({
      kind: "updated",
      fields: [{ path: "steps[st3]", before: ABSENT, after: step }],
    })
    if (touched?.change.kind !== "updated") throw new Error("expected an update")
    expect(writePaths(after, touched.change.fields, "back").steps).toEqual(base.steps)
    expect(readPath(after as never, "steps[st3].text")).toBe("Research the company")
  })

  it("returns null when only volatile columns changed", () => {
    expect(diffRow(jobs, base, { ...base, version: 9, lastActivityAt: "x" })).toBeNull()
  })
})

describe("planUndo", () => {
  const moved: Job = { ...base, stage: "closed", closure: { reason: "withdrew" } }
  const receipt = [diffRow(jobs, base, moved)].filter((t) => t !== null)

  it("restores a move after an unrelated change", () => {
    const now = { ...moved, version: 5, steps: [{ ...base.steps[0]!, done: true }, base.steps[1]!] }
    const plan = planUndo(jobs, receipt, new Map([["job1", now]]), clock)
    expect(plan.ok && plan.value.get("job1")).toMatchObject({
      stage: "maybe",
      closure: null,
      steps: now.steps,
    })
  })

  it("refuses after a second change to the same field", () => {
    const now = { ...moved, stage: "interview", closure: null }
    const plan = planUndo(jobs, receipt, new Map([["job1", now]]), clock)
    expect(plan).toEqual({
      ok: false,
      error: { code: "changed_since", paths: ["job[job1].stage", "job[job1].closure"] },
    })
  })

  it("retires an untouched created row and refuses a touched one", () => {
    const created = [diffRow(jobs, null, base)].filter((t) => t !== null)
    const retired = planUndo(jobs, created, new Map([["job1", { ...base, version: 1 }]]), clock)
    expect(retired.ok && retired.value.get("job1")?.deletedAt).toBe(clock.now)
    const touched = planUndo(
      jobs,
      created,
      new Map([["job1", { ...base, stage: "applied" }]]),
      clock,
    )
    expect(touched.ok).toBe(false)
  })
})

describe("absent values", () => {
  const base = { id: "r1", deletedAt: null }
  it("keeps a user value shaped like the old absent marker through a stored receipt", () => {
    type Row = AggregateRow & { notes: Json }
    const kind = {
      name: "probe",
      volatile: ["version"],
      keyed: [],
    } as unknown as AggregateKind<Row>
    const before: Row = { ...base, version: 1, notes: { $absent: true } }
    const after: Row = { ...base, version: 2, notes: "plain" }
    const stored = JSON.parse(JSON.stringify(diffFields(kind, before, after))) as FieldChange[]
    expect(writePaths(after, stored, "back").notes).toEqual({ $absent: true })
  })

  it("removes a field that did not exist before, after a stored round trip", () => {
    type Row = AggregateRow & { extra?: Json }
    const kind = {
      name: "probe",
      volatile: ["version"],
      keyed: [],
    } as unknown as AggregateKind<Row>
    const stored = JSON.parse(
      JSON.stringify(diffFields(kind, { ...base, version: 1 }, { ...base, version: 2, extra: 3 })),
    ) as FieldChange[]
    expect("extra" in writePaths({ ...base, version: 2, extra: 3 }, stored, "back")).toBe(false)
  })
})
