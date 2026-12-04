import { and, eq, sql } from "drizzle-orm"
import type { Node } from "prosemirror-model"
import { Transform } from "prosemirror-transform"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { PaperId } from "../../domain/paper/ids.ts"
import { cvSchema } from "../../domain/paper/schema.ts"
import { MAX_STEP_BATCH_BYTES } from "../../domain/paper/step-limits.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase, queryRows } from "../db/client.ts"
import { paperSnapshots, paperSteps, papers } from "../db/schema/paper.ts"
import { dispatch } from "../registry/dispatch.ts"
import type { PulseHub } from "../pulse.ts"
import { paperRoutes } from "./papers.ts"
import { KEEP_STEPS_MS } from "./snapshot.ts"
import { type StepBatch, appendSteps, readSteps } from "./steps.ts"

let database: Database
const linh = UserId.parse("7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d")
const other = UserId.parse("8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1e")

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

async function newCv(): Promise<PaperId> {
  const res = await dispatch(
    database.db,
    "paper.create",
    { commandId: crypto.randomUUID() as CommandId, input: { kind: "cv" } },
    { kind: "person", userId: linh },
    systemClock(),
  )
  if (!res.ok) throw new Error(res.error.code)
  return PaperId.parse((res.value.response.result as { paperId: string }).paperId)
}

async function stored(id: PaperId): Promise<{ doc: Node; version: number }> {
  const [row] = await database.db
    .select({ doc: papers.doc, version: papers.docVersion })
    .from(papers)
    .where(eq(papers.id, id))
  if (!row) throw new Error("no paper")
  return { doc: cvSchema.nodeFromJSON(row.doc), version: row.version }
}

/** Steps that type `text` at the end of the name line. */
function typeName(doc: Node, text: string): unknown[] {
  const name = doc.child(0).child(0)
  return new Transform(doc)
    .insert(2 + name.content.size, cvSchema.text(text))
    .steps.map((s) => s.toJSON())
}

const batch = (version: number, clientId: string, steps: unknown[], from = 0): StepBatch => ({
  version,
  clientId,
  steps: steps.map((step, i) => ({ seq: from + i, step })),
})

const append = (id: PaperId, b: StepBatch, now = new Date(), userId = linh) =>
  appendSteps(database.db, userId, id, b, now)

async function stepCount(id: PaperId) {
  const [row] = await queryRows<{ n: number }>(
    database.db,
    sql`select count(*)::int as n from paper_steps where paper_id = ${id}`,
  )
  return row?.n ?? 0
}

describe("the step log", () => {
  it("appends at the right version and applies the steps to the stored text", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    const res = await append(id, batch(0, "tab-a", typeName(doc, "Linh Nguyen")))
    expect(res).toEqual({ ok: true, value: { status: "accepted", version: 1 } })
    const after = await stored(id)
    expect(after.version).toBe(1)
    expect(after.doc.child(0).child(0).textContent).toBe("Linh Nguyen")
  })

  it("answers a stale version with the missing steps and appends nothing", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    const first = typeName(doc, "Linh")
    await append(id, batch(0, "tab-a", first))
    const stale = await append(id, batch(0, "tab-b", typeName(doc, "Nam")))
    expect(stale.ok && stale.value).toEqual({
      status: "behind",
      version: 1,
      steps: [{ version: 1, clientId: "tab-a", seq: 0, step: first[0] }],
    })
    expect(await stepCount(id)).toBe(1)
    expect((await stored(id)).doc.child(0).child(0).textContent).toBe("Linh")
  })

  it("answers a retry of a batch it took with its first answer, and appends nothing", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    const sent = batch(0, "tab-a", typeName(doc, "Linh"), 7)
    const first = await append(id, sent)
    expect(first).toEqual({ ok: true, value: { status: "accepted", version: 1 } })
    expect(await append(id, sent)).toEqual(first)

    const after = await stored(id)
    await append(id, batch(1, "tab-b", typeName(after.doc, " Nguyen")))
    expect(await append(id, sent)).toEqual(first)
    expect(await stepCount(id)).toBe(2)
    expect((await stored(id)).doc.child(0).child(0).textContent).toBe("Linh Nguyen")
  })

  it("refuses used seqs sent with other steps as seq_reused, and appends nothing", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    await append(id, batch(0, "tab-a", typeName(doc, "Linh")))
    const after = await stored(id)

    const changed = await append(id, batch(1, "tab-a", typeName(after.doc, "Nam")))
    expect(changed).toEqual({ ok: false, error: "seq_reused" })
    const longer = await append(
      id,
      batch(0, "tab-a", [...typeName(doc, "Linh"), ...typeName(doc, "!")]),
    )
    expect(longer).toEqual({ ok: false, error: "seq_reused" })
    const moved = await append(id, batch(1, "tab-a", typeName(doc, "Linh")))
    expect(moved).toEqual({ ok: false, error: "seq_reused" })

    expect(await stepCount(id)).toBe(1)
    expect((await stored(id)).doc.child(0).child(0).textContent).toBe("Linh")
  })

  it("checks NFC on the batch's result, so a word composed over two steps is kept", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    const nfd = "Tuấn".normalize("NFD")
    const typed = new Transform(doc).insert(2, cvSchema.text(nfd))
    typed.replaceWith(2, 2 + nfd.length, cvSchema.text("Tuấn"))
    const res = await append(
      id,
      batch(
        0,
        "tab-a",
        typed.steps.map((s) => s.toJSON()),
      ),
    )
    expect(res.ok && res.value).toEqual({ status: "accepted", version: 2 })
    expect((await stored(id)).doc.child(0).child(0).textContent).toBe("Tuấn")
  })

  it("refuses NFD text as not_nfc and a change mark as refused, and changes nothing", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    const nfd = await append(id, batch(0, "tab-a", typeName(doc, "Nguyễn".normalize("NFD"))))
    expect(nfd.ok && nfd.value).toEqual({
      status: "refused",
      version: 0,
      code: "not_nfc",
      index: 0,
    })

    const contactStart = 4
    const typed = new Transform(doc).insert(contactStart, cvSchema.text("Linh"))
    const marked = typed.addMark(
      contactStart,
      contactStart + 4,
      cvSchema.marks.insertion!.create({ changeId: "c1", runId: "r1" }),
    )
    const mark = await append(
      id,
      batch(
        0,
        "tab-a",
        marked.steps.map((s) => s.toJSON()),
      ),
    )
    expect(mark.ok && mark.value).toMatchObject({ status: "refused", code: "refused", index: 1 })

    const broken = await append(
      id,
      batch(0, "tab-a", [{ stepType: "replace", from: 999, to: 1000 }]),
    )
    expect(broken.ok && broken.value).toMatchObject({ status: "refused", code: "refused" })

    expect(await stepCount(id)).toBe(0)
    expect((await stored(id)).doc.toJSON()).toEqual(doc.toJSON())
  })

  it("never shows or takes steps for another person's Paper", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    expect(await append(id, batch(0, "tab-x", typeName(doc, "x")), new Date(), other)).toEqual({
      ok: false,
      error: "not_found",
    })
    expect(await readSteps(database.db, other, id, 0)).toEqual({ ok: false, error: "not_found" })
  })

  it("snapshots every 50 steps and answers gap once old steps are dropped", async () => {
    const id = await newCv()
    let { doc } = await stored(id)
    const start = new Date("2026-01-01T00:00:00Z")
    for (let i = 0; i < 50; i++) {
      const res = await append(id, batch(i, "tab-a", typeName(doc, "a"), i), start)
      expect(res.ok && res.value.status).toBe("accepted")
      doc = (await stored(id)).doc
    }
    const snaps = await database.db
      .select({ version: paperSnapshots.version })
      .from(paperSnapshots)
      .where(and(eq(paperSnapshots.paperId, id), eq(paperSnapshots.kind, "periodic")))
    expect(snaps).toEqual([{ version: 50 }])
    expect(await stepCount(id)).toBe(50)

    const later = new Date(start.getTime() + KEEP_STEPS_MS + 60_000)
    for (let i = 50; i < 100; i++) {
      await append(id, batch(i, "tab-a", typeName(doc, "b"), i), later)
      doc = (await stored(id)).doc
    }
    expect(await stepCount(id)).toBe(50)
    const gap = await append(id, { ...batch(10, "tab-old", typeName(doc, "c")), doc: doc.toJSON() })
    expect(gap.ok && gap.value).toEqual({ status: "gap", version: 100, recovered: true })
    expect(await readSteps(database.db, linh, id, 10)).toEqual({
      ok: true,
      value: { status: "gap", version: 100 },
    })
    const recent = await readSteps(database.db, linh, id, 99)
    expect(recent.ok && recent.value.status === "steps" && recent.value.steps).toHaveLength(1)
    const steps50 = await database.db
      .select({ version: paperSteps.version })
      .from(paperSteps)
      .where(eq(paperSteps.paperId, id))
      .orderBy(paperSteps.version)
      .limit(1)
    expect(steps50[0]?.version).toBe(51)
  })
})

describe("POST /api/paper/:id/steps", () => {
  const routes = () =>
    paperRoutes({ db: database.db, pulses: {} as PulseHub, identify: () => linh })
  const post = (id: PaperId, body: unknown) =>
    routes().request(`/paper/${id}/steps`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })

  it("answers a retry with the first answer and other steps under used seqs with 409", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    const sent = batch(0, "tab-a", typeName(doc, "Linh"))
    const first = await post(id, sent)
    expect(first.status).toBe(200)
    const again = await post(id, sent)
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual(await first.json())

    const after = await stored(id)
    const reused = await post(id, batch(1, "tab-a", typeName(after.doc, "Nam")))
    expect(reused.status).toBe(409)
    expect(await reused.json()).toMatchObject({ code: "seq_reused" })
    expect(await stepCount(id)).toBe(1)
  })

  it("refuses a seq or version past int4 and a seq used twice in one batch with 400", async () => {
    const id = await newCv()
    const { doc } = await stored(id)
    const [step] = typeName(doc, "Linh")
    for (const body of [
      { version: 0, clientId: "tab-a", steps: [{ seq: 3_000_000_000, step }] },
      { version: 3_000_000_000, clientId: "tab-a", steps: [{ seq: 0, step }] },
      {
        version: 0,
        clientId: "tab-a",
        steps: [
          { seq: 1, step },
          { seq: 1, step },
        ],
      },
    ]) {
      const res = await post(id, body)
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: "schema" })
    }
    expect(await stepCount(id)).toBe(0)
  })

  it("takes a two-page CV typed as 1,000 steps with its whole text, and refuses past 1 MiB", async () => {
    const id = await newCv()
    let { doc } = await stored(id)
    const steps: unknown[] = []
    for (let i = 0; i < 1000; i++) {
      const tr = new Transform(doc).insert(
        2 + doc.child(0).child(0).content.size,
        cvSchema.text("Linh Nguyen "),
      )
      steps.push(tr.steps[0]!.toJSON())
      doc = tr.doc
    }
    const typed = { ...batch(0, "tab-a", steps), doc: doc.toJSON() }
    const bytes = JSON.stringify(typed).length
    expect(bytes).toBeLessThan(MAX_STEP_BATCH_BYTES / 2)
    expect((await post(id, typed)).status).toBe(200)

    const huge = JSON.stringify({
      ...batch(1000, "tab-a", [], 1000),
      doc: "x".repeat(MAX_STEP_BATCH_BYTES),
    })
    const res = await post(id, huge)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ code: "too_large" })
    expect(await stepCount(id)).toBe(1000)
  })
})
