import { history, undo } from "@tiptap/pm/history"
import { EditorState, TextSelection } from "@tiptap/pm/state"
import { and, eq } from "drizzle-orm"
import type { Node } from "prosemirror-model"
import { Step } from "prosemirror-transform"
import { collab, receiveTransaction } from "prosemirror-collab"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, RunId, type ToolUseId, UserId } from "../../domain/ids.ts"
import { ID_NODE_TYPES, PaperId, TEXT_BLOCK_TYPES } from "../../domain/paper/ids.ts"
import {
  type CoachOp,
  applyCoachOp,
  changedText,
  indexBlocks,
  keptText,
  pendingChanges,
  resolveChange,
} from "../../domain/paper/ops.ts"
import { cvSchema } from "../../domain/paper/schema.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { receipts } from "../db/schema/core.ts"
import { paperOps, papers } from "../db/schema/paper.ts"
import { dispatch } from "../registry/dispatch.ts"
import { resolveChanges, undoRun, writeCoachOp } from "./coach-ops.ts"
import { appendSteps, readSteps } from "./steps.ts"

/* ------------------------------------------------------------------ */
/* G1b: the fixed-seed property test, run against the product code.     */
/* ------------------------------------------------------------------ */

const SEED = 20261129
const RUNS = 1000

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
type Rng = () => number

const VOCAB = [
  "Nguyễn",
  "Thị",
  "Thuỳ",
  "Linh",
  "đã",
  "three",
  "3",
  "quản",
  "lý",
  "dự",
  "án",
  "và",
  "tăng",
  "doanh",
  "thu",
  "40%",
  "Đại",
  "học",
  "Kinh",
  "tế",
  "team",
  "of",
  "led",
  "Ran",
  "12",
  "campaigns",
  "views.",
  "100k",
  "Lumière,",
  "bán",
  "hàng",
  "Hà",
  "Nội",
  "a",
  "the",
].map((w) => w.normalize("NFC"))

const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)]!
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1))
const words = (rng: Rng, lo: number, hi: number) =>
  Array.from({ length: int(rng, lo, hi) }, () => pick(rng, VOCAB)).join(" ")

function randomCv(rng: Rng): Node {
  let n = 0
  const id = () => `n${n++}`
  const t = (text: string) => (text ? [{ type: "text", text }] : [])
  const para = () => ({ type: "paragraph", attrs: { id: id() }, content: t(words(rng, 2, 10)) })
  const item = () => ({ type: "listItem", attrs: { id: id() }, content: [para()] })
  const list = () => ({
    type: "list",
    attrs: { id: id() },
    content: Array.from({ length: int(rng, 2, 4) }, item),
  })
  const block = () => (rng() < 0.4 ? para() : list())
  const entry = () => ({
    type: "entry",
    attrs: { id: id() },
    content: [
      { type: "entryTitle", attrs: { id: id() }, content: t(words(rng, 1, 4)) },
      { type: "entryDate", attrs: { id: id() }, content: t(words(rng, 1, 2)) },
      ...Array.from({ length: int(rng, 0, 2) }, block),
    ],
  })
  const section = () => ({
    type: "section",
    attrs: { id: id(), kind: "custom" },
    content: [
      { type: "sectionTitle", attrs: { id: id() }, content: t(words(rng, 1, 2)) },
      ...Array.from({ length: int(rng, 1, 3) }, () => (rng() < 0.5 ? entry() : block())),
    ],
  })
  return cvSchema.nodeFromJSON({
    type: "doc",
    content: [
      {
        type: "header",
        attrs: { id: id() },
        content: [
          { type: "name", attrs: { id: id() }, content: t(words(rng, 2, 3)) },
          { type: "contact", attrs: { id: id() }, content: t(words(rng, 2, 5)) },
        ],
      },
      ...Array.from({ length: int(rng, 1, 3) }, section),
    ],
  })
}

const PAPER = "5d1f6c1e-0000-4000-8000-000000000001"

function randomOp(rng: Rng, doc: Node): CoachOp {
  const blocks = [...indexBlocks(doc).entries()]
  const texts = blocks.filter(([, b]) =>
    (TEXT_BLOCK_TYPES as readonly string[]).includes(b.node.type.name),
  )
  const targets = blocks.filter(
    ([, b]) =>
      ["section", "entry", "list", "listItem"].includes(b.node.type.name) ||
      (b.node.type.name === "paragraph" && b.parent.type.name !== "listItem"),
  )
  const roll = rng()
  if (roll < 0.5 || targets.length < 2) {
    const [blockId, at] = pick(rng, texts)
    const current = keptText(at.node)
    const replace =
      rng() < 0.5 && current ? current.replace(/\S+/u, words(rng, 1, 2)) : words(rng, 1, 8)
    return { op: "replace_text", paperId: PAPER, blockId, expect: current, replace: replace || "x" }
  }
  if (roll < 0.65) {
    const [after, at] = pick(rng, targets)
    const kind = at.node.type.name === "listItem" ? "listItem" : "paragraph"
    return {
      op: "insert_block",
      paperId: PAPER,
      after,
      block: { kind, style: "normal", text: words(rng, 1, 6) },
    }
  }
  if (roll < 0.8) {
    const [target, at] = pick(rng, targets)
    return { op: "delete_block", paperId: PAPER, target, expect: keptText(at.node) }
  }
  const [target] = pick(rng, targets)
  const [after] = pick(rng, targets)
  return { op: "move_block", paperId: PAPER, target, after }
}

/** Every text block by id, as JSON, for the blocks outside `skip`. */
function textBlocks(doc: Node, skip: ReadonlySet<string>): Map<string, string> {
  const out = new Map<string, string>()
  const walk = (node: Node, skipped: boolean) => {
    const id = node.attrs.id as string | undefined
    const inside = skipped || (id !== undefined && skip.has(id))
    if (node.isTextblock) {
      if (!inside && id) out.set(id, JSON.stringify(node.toJSON()))
      return
    }
    node.forEach((child) => walk(child, inside))
  }
  walk(doc, false)
  return out
}

describe("G1b property test on the product code", () => {
  it(`holds for ${RUNS} seeded runs`, () => {
    const rng = mulberry32(SEED)
    const counts = { applied: 0, reverts: 0, keeps: 0, untouched: 0, refusals: 0, ctrlZ: 0 }
    for (let run = 0; run < RUNS; run++) {
      const before = randomCv(rng)
      const op = randomOp(rng, before)
      const res = applyCoachOp(before, op, {
        changeId: `c${run}`,
        runId: "r1",
        newId: (() => {
          let n = 0
          return () => `new${run}-${n++}`
        })(),
      })
      if (!res.ok) continue
      counts.applied++
      const after = res.value.tr.doc

      // No op touches a block it did not name.
      const named = new Set(res.value.named)
      if (op.op === "insert_block") named.add(res.value.named[1]!)
      expect(textBlocks(after, named)).toEqual(textBlocks(before, named))
      counts.untouched++

      // Reverting a change restores exactly the text without it.
      const undone = resolveChange(after, `c${run}`, "undo")
      expect(undone.ok && undone.value.doc.eq(before)).toBe(true)
      counts.reverts++

      // Keeping yields the replaced text.
      const kept = resolveChange(after, `c${run}`, "keep")
      if (!kept.ok) throw new Error(`keep failed on run ${run}`)
      expect(pendingChanges(kept.value.doc)).toEqual([])
      if (op.op === "replace_text") {
        expect(keptText(indexBlocks(kept.value.doc).get(op.blockId)!.node)).toBe(op.replace)
      }
      if (op.op === "delete_block") expect(indexBlocks(kept.value.doc).has(op.target)).toBe(false)
      counts.keeps++

      // A second run on a block with a pending change refuses.
      const second = applyCoachOp(
        after,
        op.op === "replace_text"
          ? { ...op, replace: `${op.replace} again` }
          : op.op === "insert_block"
            ? { ...op }
            : op,
        { changeId: `d${run}`, runId: "r2", newId: () => `other${run}` },
      )
      if (op.op !== "insert_block") {
        expect(second.ok).toBe(false)
        counts.refusals++
      }

      // Ctrl+Z never undoes a Coach step: the person types, the Coach step arrives, Ctrl+Z.
      if (run % 4 === 0) {
        const typed = personTypesThenUndoes(before, after, res.value.tr.steps, named)
        if (typed) {
          expect(pendingChanges(typed).map((c) => c.changeId)).toEqual([`c${run}`])
          counts.ctrlZ++
        }
      }
    }
    expect(counts.applied).toBeGreaterThan(RUNS / 2)
    expect(counts.reverts).toBe(counts.applied)
    expect(counts.refusals).toBeGreaterThan(RUNS / 4)
    expect(counts.ctrlZ).toBeGreaterThan(50)
  })
})

/**
 * The person types a word in a block the op did not name, the Coach's steps arrive as remote
 * steps, then Ctrl+Z. Returns the document after the undo, or null when no block was free.
 */
function personTypesThenUndoes(
  before: Node,
  coachDoc: Node,
  coachSteps: readonly Step[],
  named: ReadonlySet<string>,
): Node | null {
  const free = [...textBlocks(before, named).keys()]
  const target = free.find((id) => keptText(indexBlocks(before).get(id)!.node).length > 0)
  if (!target) return null
  let state = EditorState.create({ doc: before, plugins: [history(), collab({ clientID: "tab" })] })
  const at = indexBlocks(state.doc).get(target)!
  const end = at.pos + at.node.nodeSize - 1
  state = state.apply(
    state.tr.setSelection(TextSelection.create(state.doc, end)).insertText(" mới"),
  )
  state = state.apply(
    receiveTransaction(
      state,
      coachSteps.map((s) => Step.fromJSON(cvSchema, s.toJSON())),
      coachSteps.map(() => "server"),
    ),
  )
  let next: EditorState | null = null
  undo(state, (tr) => {
    next = state.apply(tr)
  })
  const undone = (next ?? state) as EditorState
  expect(keptText(indexBlocks(undone.doc).get(target)!.node)).toBe(
    keptText(indexBlocks(before).get(target)!.node),
  )
  expect(changedText(undone.doc)).toBe(changedText(coachDoc))
  return undone.doc
}

/* ------------------------------------------------------------------ */
/* The step log writer, Keep, Undo and Undo changes, on PGlite.          */
/* ------------------------------------------------------------------ */

let database: Database
const linh = UserId.parse("7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d")
const runId = RunId.parse("1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f")
const tool = (n: number) => `toolu_${n}` as ToolUseId

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

async function seededCv(): Promise<{ id: PaperId; doc: Node }> {
  const res = await dispatch(
    database.db,
    "paper.create",
    { commandId: crypto.randomUUID() as CommandId, input: { kind: "cv" } },
    { kind: "person", userId: linh },
    systemClock(),
  )
  if (!res.ok) throw new Error(res.error.code)
  const id = PaperId.parse((res.value.response.result as { paperId: string }).paperId)
  const [row] = await database.db
    .select({ doc: papers.doc, docVersion: papers.docVersion })
    .from(papers)
    .where(eq(papers.id, id))
  const doc = cvSchema.nodeFromJSON(row!.doc)
  const name = indexBlocks(doc).get(
    [...indexBlocks(doc).entries()].find(([, b]) => b.node.type.name === "name")![0],
  )!
  const typed = (await import("prosemirror-transform")).Transform
  const tr = new typed(doc).insert(name.pos + 1, cvSchema.text("Wrote three videos"))
  const appended = await appendSteps(
    database.db,
    linh,
    id,
    {
      version: row!.docVersion,
      clientId: "tab",
      steps: tr.steps.map((s, i) => ({ seq: i, step: s.toJSON() })),
    },
    new Date(),
  )
  if (!appended.ok || appended.value.status !== "accepted") throw new Error("seed failed")
  return { id, doc: tr.doc }
}

const nameId = (doc: Node) =>
  [...indexBlocks(doc).entries()].find(([, b]) => b.node.type.name === "name")![0]

const replaceThree = (id: PaperId, doc: Node): CoachOp => ({
  op: "replace_text",
  paperId: id,
  blockId: nameId(doc),
  expect: "Wrote three videos",
  replace: "Wrote 3 videos",
})

async function storedDoc(id: PaperId) {
  const [row] = await database.db
    .select({ doc: papers.doc, docVersion: papers.docVersion })
    .from(papers)
    .where(eq(papers.id, id))
  return { doc: cvSchema.nodeFromJSON(row!.doc), version: row!.docVersion }
}

describe("writeCoachOp", () => {
  it("writes the change as steps with a handle receipt, and a repeat changes nothing", async () => {
    const { id, doc } = await seededCv()
    const cause = { userId: linh, runId, toolUseId: tool(1) }
    const first = await writeCoachOp(database.db, cause, replaceThree(id, doc), systemClock())
    if (!first.ok) throw new Error(first.error.code)
    const again = await writeCoachOp(database.db, cause, replaceThree(id, doc), systemClock())
    expect(again.ok && again.value.changeId).toBe(first.value.changeId)

    const stored = await storedDoc(id)
    expect(stored.version).toBe(first.value.version)
    expect(changedText(stored.doc)).toContain("Wrote 3 videos")
    const steps = await readSteps(database.db, linh, id, first.value.version - 1)
    expect(steps.ok && steps.value.status === "steps" && steps.value.steps[0]?.clientId).toMatch(
      /^server:/,
    )
    const handles = await database.db
      .select({ handle: receipts.handle, command: receipts.command })
      .from(receipts)
      .where(and(eq(receipts.userId, linh), eq(receipts.runId, runId)))
    expect(handles).toEqual([
      { handle: { paperId: id, changeId: first.value.changeId }, command: "paper.replace_text" },
    ])
  })

  it("answers out_of_date with the current text", async () => {
    const { id, doc } = await seededCv()
    const res = await writeCoachOp(
      database.db,
      { userId: linh, runId, toolUseId: tool(2) },
      { ...replaceThree(id, doc), expect: "Wrote two videos" } as CoachOp,
      systemClock(),
    )
    expect(res).toEqual({
      ok: false,
      error: { code: "out_of_date", current: "Wrote three videos" },
    })
  })

  it("holds while the person types in the named block, then refuses", async () => {
    const { id, doc } = await seededCv()
    await database.db
      .update(papers)
      .set({ typingIds: [nameId(doc)], typingAt: new Date() })
      .where(eq(papers.id, id))
    let waited = 0
    const keepsTyping = async (ms: number) => {
      waited += ms
      await database.db
        .update(papers)
        .set({ typingAt: new Date(Date.now() + waited) })
        .where(eq(papers.id, id))
    }
    const res = await writeCoachOp(
      database.db,
      { userId: linh, runId, toolUseId: tool(3) },
      replaceThree(id, doc),
      systemClock(),
      { now: () => Date.now() + waited, wait: keepsTyping },
    )
    expect(res).toEqual({ ok: false, error: { code: "composing_hold" } })
    expect(waited).toBeGreaterThanOrEqual(8000)

    await database.db.update(papers).set({ typingAt: new Date() }).where(eq(papers.id, id))
    let paused = 0
    const lands = await writeCoachOp(
      database.db,
      { userId: linh, runId, toolUseId: tool(4) },
      replaceThree(id, doc),
      systemClock(),
      { now: () => Date.now() + paused, wait: async (ms) => void (paused += ms) },
    )
    expect(lands.ok).toBe(true)
    expect(paused).toBeGreaterThan(0)
  })

  it("refuses a client step that sets a block's suggest", async () => {
    const { id } = await seededCv()
    const { doc, version } = await storedDoc(id)
    const section = [...indexBlocks(doc).values()].find((b) => b.node.type.name === "header")!
    const step = {
      stepType: "attr",
      pos: section.pos,
      attr: "suggest",
      value: { kind: "delete", changeId: "x", runId: "y" },
    }
    const res = await appendSteps(
      database.db,
      linh,
      id,
      { version, clientId: "tab2", steps: [{ seq: 0, step }] },
      new Date(),
    )
    expect(res.ok && res.value.status).toBe("refused")
  })
})

describe("Keep, Undo and Undo changes", () => {
  it("Undo restores the text and Keep leaves the new text, each on the server", async () => {
    const { id, doc } = await seededCv()
    const a = await writeCoachOp(
      database.db,
      { userId: linh, runId, toolUseId: tool(10) },
      replaceThree(id, doc),
      systemClock(),
    )
    if (!a.ok) throw new Error(a.error.code)
    const undone = await resolveChanges(
      database.db,
      linh,
      id,
      { mode: "undo", changeIds: [a.value.changeId] },
      new Date(),
    )
    expect(undone.ok && undone.value.resolved).toEqual([a.value.changeId])
    expect(keptText((await storedDoc(id)).doc)).toContain("Wrote three videos")
    expect(pendingChanges((await storedDoc(id)).doc)).toEqual([])

    const again = await resolveChanges(
      database.db,
      linh,
      id,
      { mode: "keep", changeIds: [a.value.changeId] },
      new Date(),
    )
    expect(again.ok && again.value.alreadyResolved).toEqual([a.value.changeId])
  })

  it("Undo changes reverts a mixed run's Paper changes and its copy, and keeps the person's edit", async () => {
    const { id, doc } = await seededCv()
    const mixed = RunId.parse("2c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f")
    const change = await writeCoachOp(
      database.db,
      { userId: linh, runId: mixed, toolUseId: tool(20) },
      replaceThree(id, doc),
      systemClock(),
    )
    if (!change.ok) throw new Error(change.error.code)
    const copy = await dispatch(
      database.db,
      "paper.duplicate",
      { commandId: crypto.randomUUID() as CommandId, input: { paperId: id } },
      { kind: "coach", userId: linh, runId: mixed, toolUseId: tool(21) },
      systemClock(),
    )
    if (!copy.ok) throw new Error(copy.error.code)
    const copyId = (copy.value.response.result as { paperId: string }).paperId

    // The person types elsewhere after the run.
    const now = await storedDoc(id)
    const contact = [...indexBlocks(now.doc).values()].find((b) => b.node.type.name === "contact")!
    const { Transform } = await import("prosemirror-transform")
    const tr = new Transform(now.doc).insert(contact.pos + 1, cvSchema.text("Hà Nội"))
    await appendSteps(
      database.db,
      linh,
      id,
      {
        version: now.version,
        clientId: "tab3",
        steps: tr.steps.map((s, i) => ({ seq: i, step: s.toJSON() })),
      },
      new Date(),
    )

    const res = await undoRun(database.db, linh, mixed, systemClock())
    expect(res).toEqual({ ok: true, value: { undone: 2, alreadyResolved: 0 } })
    const after = await storedDoc(id)
    expect(keptText(after.doc)).toContain("Wrote three videos")
    expect(keptText(after.doc)).toContain("Hà Nội")
    expect(pendingChanges(after.doc)).toEqual([])
    const [copyRow] = await database.db
      .select({ deletedAt: papers.deletedAt })
      .from(papers)
      .where(eq(papers.id, copyId))
    expect(copyRow?.deletedAt).not.toBeNull()
    const [op] = await database.db
      .select({ status: paperOps.status })
      .from(paperOps)
      .where(eq(paperOps.id, change.value.changeId))
    expect(op?.status).toBe("undone")

    const repeat = await undoRun(database.db, linh, mixed, systemClock())
    expect(repeat).toEqual(res)
  })
})

it("keeps every id-carrying node type known to the op index", () => {
  expect(ID_NODE_TYPES).toContain("listItem")
})
