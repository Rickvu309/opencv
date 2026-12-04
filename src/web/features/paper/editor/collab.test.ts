import { Fragment, type Node, Slice } from "@tiptap/pm/model"
import { history, undo } from "@tiptap/pm/history"
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state"
import { AddMarkStep, ReplaceStep, Step } from "@tiptap/pm/transform"
import { collab, getVersion } from "prosemirror-collab"
import { describe, expect, it } from "vitest"
import { blankPaperJson } from "../../../../domain/paper/json.ts"
import { paperSchema, isNfcDoc } from "../../../../domain/paper/schema.ts"
import { MAX_STEPS_PER_BATCH, MAX_STEP_BATCH_BYTES } from "../../../../domain/paper/step-limits.ts"
import {
  type AppendAnswer,
  PaperSync,
  SEND_LIMITS,
  type StoredStep,
  type Transport,
  nextBatch,
} from "./collab.ts"
import { IncomingGate } from "./incoming-gate.ts"
import { editorSchema } from "./nodes.ts"
import { memoryStore } from "./pending-store.ts"

/**
 * Ported from the G1b property test on branch `spike/g1`: random typing in two tabs, Coach
 * steps landing from the server, holds for composition and Backspace, undo, and a crashed tab
 * recovered from its saved steps. The authority below follows `src/server/paper/steps.ts`.
 */

const schema = editorSchema()
let clock = 0
const SEED = 20261129
const RUNS = 150

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The Coach rewrites only the skeleton's own words, so undoing typing never takes a change with it. */
const TITLES = ["Experience", "Education", "Skills"]
const WORDS = [
  "Nguyễn",
  "Văn",
  "Tuấn",
  "Đại",
  "học",
  "thực",
  "tập",
  "sinh",
  "Ran",
  "12",
  "views.",
  "Lumière",
]

class Authority {
  doc: Node
  log: StoredStep[] = []
  seen = new Set<string>()
  constructor(doc: Node) {
    this.doc = paperSchema.nodeFromJSON(doc.toJSON())
  }
  append(clientId: string, version: number, steps: { seq: number; step: unknown }[]): AppendAnswer {
    // As the route does: a batch past its step count or body limit is refused before it is read.
    const bytes = new TextEncoder().encode(JSON.stringify({ version, clientId, steps })).length
    if (steps.length > MAX_STEPS_PER_BATCH) return { status: "rejected", code: "schema" }
    if (bytes > MAX_STEP_BATCH_BYTES) return { status: "rejected", code: "too_large" }
    // As the server does: a batch under held seqs replays its first answer when every step
    // matches, and is refused as `seq_reused` otherwise.
    const held = steps.map((s) => this.log.find((l) => l.clientId === clientId && l.seq === s.seq))
    if (held.some(Boolean)) {
      const same = held.every(
        (h, i) =>
          h?.version === version + i + 1 &&
          JSON.stringify(h.step) === JSON.stringify(steps[i]!.step),
      )
      return same
        ? { status: "accepted", version: version + steps.length }
        : { status: "seq_reused" }
    }
    if (version !== this.log.length) {
      return { status: "behind", version: this.log.length, steps: this.log.slice(version) }
    }
    let doc = this.doc
    for (const s of steps) {
      const step = Step.fromJSON(paperSchema, s.step)
      if (step instanceof AddMarkStep && ["insertion", "deletion"].includes(step.mark.type.name)) {
        return { status: "refused", version, code: "refused" }
      }
      const next = step.apply(doc).doc
      if (!next) return { status: "refused", version, code: "refused" }
      next.check()
      doc = next
    }
    if (!isNfcDoc(doc)) return { status: "refused", version, code: "not_nfc" }
    for (const s of steps) {
      const key = `${clientId}:${s.seq}`
      if (this.seen.has(key)) throw new Error(`seq ${key} sent twice`)
      this.seen.add(key)
      this.log.push({ version: this.log.length + 1, clientId, seq: s.seq, step: s.step })
    }
    this.doc = doc
    return { status: "accepted", version: this.log.length }
  }
  /** A Coach change: struck old words and an inserted new word, written by the server. */
  coach(rng: () => number, runId: string): void {
    const spans: { from: number; to: number }[] = []
    this.doc.descendants((node, pos) => {
      if (node.isText && !node.marks.length) {
        for (const m of node.text!.matchAll(/\S+/g)) {
          if (TITLES.includes(m[0]))
            spans.push({ from: pos + m.index, to: pos + m.index + m[0].length })
        }
      }
    })
    if (!spans.length) return
    const { from, to } = spans[Math.floor(rng() * spans.length)]!
    const attrs = { changeId: `chg-${this.log.length}`, runId }
    const del = new AddMarkStep(from, to, paperSchema.marks.deletion!.create(attrs))
    const word = paperSchema.text(" 3", [paperSchema.marks.insertion!.create(attrs)])
    const ins = new ReplaceStep(to, to, new Slice(Fragment.from(word), 0, 0))
    for (const step of [del, ins]) {
      this.doc = step.apply(this.doc).doc!
      this.log.push({
        version: this.log.length + 1,
        clientId: "coach",
        seq: this.log.length,
        step: step.toJSON(),
      })
    }
  }
}

type Tab = {
  state: EditorState
  sync: PaperSync
  gate: IncomingGate
  composing: boolean
  frame: (() => void)[]
  clientId: string
}

function openTab(
  auth: Authority,
  clientId: string,
  store = memoryStore(),
  recovered?: {
    version: number
    doc: unknown
    steps: readonly unknown[]
    confirmed: number
    refused?: string
  },
) {
  const version = recovered?.version ?? auth.log.length
  const doc = schema.nodeFromJSON(recovered?.doc ?? auth.doc.toJSON())
  const tab = { composing: false, frame: [] as (() => void)[], clientId } as Tab
  tab.state = EditorState.create({
    doc,
    plugins: [history({ newGroupDelay: 0 }), collab({ version, clientID: clientId })],
  })
  if (recovered) {
    const tr = tab.state.tr
    for (const json of recovered.steps) tr.step(Step.fromJSON(schema, json))
    tab.state = tab.state.apply(tr.setMeta("addToHistory", false))
  }
  tab.gate = new IncomingGate(
    () => tab.composing,
    (fn) => tab.frame.push(fn),
  )
  const transport: Transport = {
    post: async (batch) => auth.append(batch.clientId, batch.version, [...batch.steps]),
    since: async (v) => ({ status: "steps", version: auth.log.length, steps: auth.log.slice(v) }),
  }
  tab.sync = new PaperSync({
    host: {
      schema,
      state: () => tab.state,
      dispatch: (tr: Transaction) => (tab.state = tab.state.apply(tr)),
    },
    paperId: "p1",
    clientId,
    transport,
    store,
    gate: tab.gate,
    doc,
    confirmed: recovered?.confirmed ?? 0,
    ...(recovered?.refused !== undefined && { refused: recovered.refused }),
    lastInput: () => 0,
    now: () => (clock += 5000),
    onGap: () => {
      throw new Error("gap")
    },
    onRefused: (code) => {
      throw new Error(`refused ${code}`)
    },
  })
  return { tab, store }
}

function typeWord(tab: Tab, rng: () => number) {
  const blocks: number[] = []
  tab.state.doc.descendants((node, pos) => {
    if (node.isTextblock && node.attrs.style !== "title") blocks.push(pos + 1 + node.content.size)
  })
  const at = blocks[Math.floor(rng() * blocks.length)]!
  const word = ` ${WORDS[Math.floor(rng() * WORDS.length)]}`
  const tr = tab.state.tr.setSelection(TextSelection.create(tab.state.doc, at)).insertText(word)
  tab.state = tab.state.apply(tr)
}

const coachMarks = (doc: Node) => {
  const ids: string[] = []
  doc.descendants((n) => {
    for (const m of n.marks)
      if (m.type.name === "insertion" || m.type.name === "deletion")
        ids.push(`${m.type.name}:${m.attrs.changeId}:${n.text}`)
  })
  return ids.sort()
}

async function settle(tabs: Tab[], auth: Authority) {
  for (let round = 0; round < 30; round++) {
    for (const tab of tabs) {
      tab.composing = false
      tab.gate.compositionEnded()
      for (const fn of tab.frame.splice(0)) fn()
      await tab.sync.tick()
    }
    if (tabs.every((t) => t.sync.settled && getVersion(t.state) === auth.log.length)) return
  }
  throw new Error(
    `did not settle: ${tabs.map((t) => `${t.clientId} v${getVersion(t.state)} settled=${t.sync.settled} composing=${t.composing} queued`).join(", ")} log=${auth.log.length}`,
  )
}

describe("the Paper collab client", () => {
  it("converges two tabs and the server under typing, Coach steps, holds and undo", async () => {
    for (let run = 0; run < RUNS; run++) {
      const rng = mulberry32(SEED + run)
      let n = 0
      const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
      const a = openTab(auth, "tab-a").tab
      const b = openTab(auth, "tab-b").tab
      for (let op = 0; op < 25; op++) {
        const tab = rng() < 0.5 ? a : b
        const r = rng()
        if (r < 0.55) typeWord(tab, rng)
        else if (r < 0.65) auth.coach(rng, `run-${run}`)
        else if (r < 0.75) {
          tab.composing = !tab.composing
          if (!tab.composing) tab.gate.compositionEnded()
        } else if (r < 0.82) tab.gate.backspace()
        else if (r < 0.9) {
          const before = coachMarks(tab.state.doc)
          undo(tab.state, (tr) => (tab.state = tab.state.apply(tr)))
          for (const mark of before) expect(coachMarks(tab.state.doc), `run ${run}`).toContain(mark)
        } else {
          const held = tab.gate.held
          const doc = tab.state.doc
          await Promise.race([tab.sync.tick(), new Promise((r) => setTimeout(r, 0))])
          if (held) expect(tab.state.doc.eq(doc), `run ${run} applied while held`).toBe(true)
        }
      }
      await settle([a, b], auth)
      expect(a.state.doc.toJSON(), `run ${run}`).toEqual(auth.doc.toJSON())
      expect(b.state.doc.toJSON(), `run ${run}`).toEqual(auth.doc.toJSON())
    }
  })

  it("never lets Ctrl+Z undo a Coach step", async () => {
    let n = 0
    const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
    const { tab } = openTab(auth, "tab-a")
    const rng = mulberry32(SEED)
    for (let i = 0; i < 6; i++) typeWord(tab, rng)
    await settle([tab], auth)
    auth.coach(rng, "run-1")
    await settle([tab], auth)
    const coach = coachMarks(auth.doc)
    expect(coach.length).toBeGreaterThan(0)
    for (let i = 0; i < 20; i++) undo(tab.state, (tr) => (tab.state = tab.state.apply(tr)))
    expect(coachMarks(tab.state.doc)).toEqual(coach)
    expect(tab.state.doc.textContent).not.toMatch(new RegExp(WORDS.join("|")))
  })

  it("holds incoming steps while composing and for one frame after Backspace", async () => {
    let n = 0
    const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
    const { tab } = openTab(auth, "tab-a")
    const other = openTab(auth, "tab-b").tab
    typeWord(other, mulberry32(1))
    await settle([other], auth)

    tab.composing = true
    await Promise.race([tab.sync.tick(), Promise.resolve()])
    expect(getVersion(tab.state)).toBe(0)
    tab.composing = false
    tab.gate.backspace()
    tab.gate.compositionEnded()
    expect(getVersion(tab.state)).toBe(0)
    for (const fn of tab.frame.splice(0)) fn()
    await Promise.resolve()
    expect(getVersion(tab.state)).toBe(auth.log.length)
  })

  it("replays a crashed tab's saved steps with nothing lost", async () => {
    let n = 0
    const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
    const store = memoryStore()
    const { tab } = openTab(auth, "tab-a", store)
    const rng = mulberry32(7)
    typeWord(tab, rng)
    await settle([tab], auth)
    typeWord(tab, rng)
    typeWord(tab, rng)
    const typed = tab.state.doc.textContent
    const offline: Transport["post"] = async () => {
      throw new Error("offline")
    }
    ;(tab.sync as unknown as { o: { transport: Transport } }).o.transport.post = offline
    await tab.sync.tick()
    const [record] = await store.list("p1")
    expect(record!.steps.length).toBeGreaterThan(0)

    const base = auth.doc.textContent
    const other = openTab(auth, "tab-b").tab
    typeWord(other, rng)
    await settle([other], auth)
    const otherText = other.state.doc.textContent

    const reopened = openTab(auth, record!.clientId, store, record).tab
    expect(reopened.state.doc.textContent).toBe(typed)
    await settle([reopened, other], auth)
    expect(reopened.state.doc.toJSON()).toEqual(auth.doc.toJSON())
    const count = (text: string, word: string) => text.split(word).length - 1
    for (const word of WORDS) {
      const expected = count(typed, word) + count(otherText, word) - count(base, word)
      expect(count(auth.doc.textContent, word), word).toBe(expected)
    }
    expect(await store.list("p1")).toEqual([])
  })

  it("confirms a resend whose answer was lost, alone or with steps typed since", async () => {
    let n = 0
    const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
    const { tab } = openTab(auth, "tab-a")
    const rng = mulberry32(11)
    const sync = tab.sync as unknown as { o: { transport: { post: Transport["post"] } } }
    const { post } = sync.o.transport
    const losesAnswer: Transport["post"] = async (batch) => {
      sync.o.transport.post = post
      await post(batch)
      throw new Error("connection reset")
    }

    sync.o.transport.post = losesAnswer
    typeWord(tab, rng)
    await tab.sync.tick()
    await settle([tab], auth)
    expect(tab.state.doc.toJSON()).toEqual(auth.doc.toJSON())

    sync.o.transport.post = losesAnswer
    typeWord(tab, rng)
    await tab.sync.tick()
    typeWord(tab, rng)
    await settle([tab], auth)
    expect(tab.state.doc.toJSON()).toEqual(auth.doc.toJSON())
  })

  it("saves thousands of steps typed offline in batches the server takes, in seq order", async () => {
    for (const keys of [1100, 5000]) {
      let n = 0
      const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
      const { tab, store } = openTab(auth, "tab-a")
      const sync = tab.sync as unknown as { o: { transport: { post: Transport["post"] } } }
      const { post } = sync.o.transport
      const sent: { count: number; firstSeq: number }[] = []
      sync.o.transport.post = async () => {
        throw new Error("offline")
      }
      let at = 0
      tab.state.doc.descendants((node, pos) => {
        if (!at && node.attrs.style === "subtitle") at = pos + 1
      })
      const letters = "Nguyễn Thị Linh thực tập sinh "
      let typed = ""
      for (let i = 0; i < keys; i++) {
        const ch = letters[i % letters.length]!
        tab.state = tab.state.apply(tab.state.tr.insertText(ch, at + typed.length))
        typed += ch
      }
      await tab.sync.tick()
      expect((await store.list("p1"))[0]?.steps).toHaveLength(keys)

      sync.o.transport.post = (batch) => {
        sent.push({ count: batch.steps.length, firstSeq: batch.steps[0]!.seq })
        return post(batch)
      }
      for (let i = 0; i < 10 && !tab.sync.settled; i++) await tab.sync.tick()
      expect(tab.sync.settled).toBe(true)
      expect(auth.log).toHaveLength(keys)
      expect(sent.every((b) => b.count <= MAX_STEPS_PER_BATCH)).toBe(true)
      expect(sent.map((b) => b.firstSeq)).toEqual(sent.map((_, i) => i * MAX_STEPS_PER_BATCH))
      expect(auth.log.map((l) => l.seq)).toEqual(auth.log.map((_, i) => i))
      expect(auth.doc.toJSON()).toEqual(tab.state.doc.toJSON())
      expect(auth.doc.textContent).toContain(typed)
      expect(await store.list("p1")).toEqual([])
    }
  })

  it("stops and keeps the steps when the server rejects a batch it cannot take", async () => {
    let n = 0
    const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
    const { tab, store } = openTab(auth, "tab-a")
    const sync = tab.sync as unknown as {
      o: { transport: { post: Transport["post"] }; onRefused: (code: string) => void }
    }
    const codes: string[] = []
    let posts = 0
    sync.o.onRefused = (code) => codes.push(code)
    sync.o.transport.post = async () => {
      posts++
      return { status: "rejected", code: "too_large" }
    }
    typeWord(tab, mulberry32(3))
    await tab.sync.tick()
    await tab.sync.tick()
    expect(codes).toEqual(["too_large"])
    expect(posts).toBe(1)
    expect((await store.list("p1"))[0]?.steps).toHaveLength(1)
  })

  it("keeps every change typed after a refusal in the store, sends none of it, and discards on request", async () => {
    let n = 0
    const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `r${n++}`)))
    const { tab, store } = openTab(auth, "tab-a")
    const sync = tab.sync as unknown as {
      o: { transport: { post: Transport["post"] }; onRefused: (code: string) => void }
    }
    const codes: string[] = []
    let posts = 0
    sync.o.onRefused = (code) => codes.push(code)
    sync.o.transport.post = async () => {
      posts++
      return { status: "refused", version: 0, code: "refused" }
    }
    const type = (text: string) => {
      const end = 1 + tab.state.doc.child(0).content.size
      tab.state = tab.state.apply(tab.state.tr.insertText(text, end))
      tab.sync.changed()
    }
    const restored = async () => {
      const [record] = await store.list("p1")
      const doc = schema.nodeFromJSON(record!.doc)
      return record!.steps.reduce<Node>((d, json) => Step.fromJSON(schema, json).apply(d).doc!, doc)
    }

    type("Linh")
    await tab.sync.tick()
    expect(codes).toEqual(["refused"])
    expect(tab.sync.local).toBe(true)
    type(" Nguyễn")
    // Saved on the change itself, before any tick.
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect((await restored()).child(0).textContent).toBe("Linh Nguyễn")
    type(" Thị")
    await tab.sync.tick()
    await tab.sync.tick()
    expect(posts).toBe(1)
    const [record] = await store.list("p1")
    expect(record?.refused).toBe("refused")
    expect((await restored()).child(0).textContent).toBe("Linh Nguyễn Thị".normalize("NFC"))

    // A tab reopened on the refused record stays local-only and sends nothing.
    const reopened = openTab(auth, "tab-a", store, record).tab
    const again = reopened.sync as unknown as typeof sync
    again.o.transport.post = async () => {
      posts++
      return { status: "accepted", version: 1 }
    }
    expect(reopened.sync.local).toBe(true)
    expect(reopened.state.doc.child(0).textContent).toBe("Linh Nguyễn Thị")
    reopened.state = reopened.state.apply(reopened.state.tr.insertText("!", 1))
    await reopened.sync.tick()
    expect(posts).toBe(1)
    expect(auth.log).toEqual([])
    expect((await restored()).child(0).textContent).toBe("!Linh Nguyễn Thị")

    await reopened.sync.discard()
    reopened.sync.changed()
    await reopened.sync.tick()
    expect(await store.list("p1")).toEqual([])
  })

  it("cuts a batch at the byte limit and never between a letter and its tone mark", () => {
    const base = paperSchema.nodeFromJSON(blankPaperJson("cv", () => "b"))
    let at = 0
    base.descendants((node, pos) => {
      if (!at && node.attrs.style === "subtitle") at = pos + 1
    })
    const typedSteps = (chars: string[]) => {
      const steps: Step[] = []
      let offset = 0
      for (const ch of chars) {
        const slice = new Slice(Fragment.from(paperSchema.text(ch)), 0, 0)
        steps.push(new ReplaceStep(at + offset, at + offset, slice))
        offset += ch.length
      }
      return steps
    }

    const many = typedSteps(Array.from({ length: 50 }, () => "ễ"))
    const size = (step: Step, seq: number) =>
      new TextEncoder().encode(JSON.stringify({ seq, step: step.toJSON() })).length + 1
    const tenSteps = many.slice(0, 10).reduce((sum, step, i) => sum + size(step, 7 + i), 0)
    const byBytes = nextBatch(base, many, 7, { steps: 1000, bytes: tenSteps })
    expect(byBytes).toHaveLength(10)
    expect(byBytes.map((b) => b.seq)).toEqual(Array.from({ length: 10 }, (_, i) => 7 + i))

    const split = typedSteps(["x", "a", "\u0300", "y"])
    expect(nextBatch(base, split, 0, { steps: 3, bytes: SEND_LIMITS.bytes })).toHaveLength(2)
    expect(nextBatch(base, split, 0, { steps: 2, bytes: SEND_LIMITS.bytes })).toHaveLength(2)
    expect(nextBatch(base, split, 0)).toHaveLength(4)
  })

  it("folds a typed NFD word to NFC before sending it", async () => {
    let n = 0
    const auth = new Authority(paperSchema.nodeFromJSON(blankPaperJson("cv", () => `b${n++}`)))
    const { tab } = openTab(auth, "tab-a")
    const nfd = "Tuấn".normalize("NFD")
    let at = 0
    tab.state.doc.descendants((node, pos) => {
      if (!at && node.attrs.style === "subtitle") at = pos + 1
    })
    tab.state = tab.state.apply(tab.state.tr.insertText(`${nfd} `, at))
    await settle([tab], auth)
    expect(auth.doc.textContent).toContain("Tuấn".normalize("NFC"))
  })
})
