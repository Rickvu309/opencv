// Replays gate G2c (spike/g2, spikes/g2/g2c) against the shipped reducer and cache rule:
// board commands with 0 to 800 ms latency, failures, Coach moves whose pulse may be lost,
// and focus refetches, all on a simulated clock with the gate's fixed seed. Every frame the
// board draws must show each card in a stage the server really held at a version no older
// than one this card was already shown at, unless the card has its own pending move.
import { describe, expect, it } from "vitest"
import { jobMove } from "../../../domain/apply/commands/job-move.ts"
import type { Board, BoardCard, Job } from "../../../domain/apply/job.ts"
import type { StageEntry } from "../../../domain/apply/reduce.ts"
import { STAGE_IDS, type StageId } from "../../../domain/apply/stages.ts"
import type { Actor } from "../../../domain/change/index.ts"
import { type CommandId, type UserId, idSourceFor } from "../../../domain/ids.ts"
import { DEFAULT_ZONE, type Instant, type LocalDate, clockAt } from "../../../domain/time.ts"
import {
  type AppliedDraft,
  type BoardCache,
  type BoardOp,
  acked,
  drain,
  failed,
  received,
  sent,
  shown,
  startCache,
  withDraft,
} from "./board-cache.ts"

const SEED = 20261129
const SEQUENCES = 1000
const MAX_LATENCY_MS = 800
const CARDS = 12
const FAILURE_RATE = 0.08
const PULSE_LOSS_RATE = 0.2
const PROFILES = {
  busy: { userWindowMs: 3000, coachWindowMs: 3500, focusWindowMs: 4000, maxCoach: 4, maxFocus: 5 },
  idle: {
    userWindowMs: 3000,
    coachWindowMs: 15000,
    focusWindowMs: 15000,
    maxCoach: 8,
    maxFocus: 10,
  },
} as const
type Profile = (typeof PROFILES)[keyof typeof PROFILES]

const userId = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a" as UserId
const person: Actor = { kind: "person", userId }
const coach: Actor = {
  kind: "coach",
  userId,
  runId: "4e5f6a7b-8c9d-4e0f-8a1b-2c3d4e5f6a7b" as never,
  toolUseId: "toolu_g2c" as never,
}
const clock = clockAt("2026-11-29T02:30:00.000Z" as Instant, DEFAULT_ZONE)
const at = "2026-11-01T02:00:00.000Z" as Instant

function mulberry32(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cardId = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`

function newJob(i: number, stage: StageId): Job {
  const applied = stage === "applied"
  return {
    id: cardId(i),
    version: 1,
    deletedAt: null,
    number: i + 1,
    stage,
    role: `Role ${i}`,
    company: "Lumière",
    deadline: null,
    url: null,
    cvPaperId: null,
    appliedOn: applied ? ("2026-11-20" as LocalDate) : null,
    sentPaperId: null,
    sentSnapshotId: null,
    followUpOn: applied ? ("2026-11-27" as LocalDate) : null,
    replyBy: null,
    offerTerms: null,
    offerStartsOn: null,
    closedOn: stage === "closed" ? ("2026-11-21" as LocalDate) : null,
    closeReason: null,
    notNowSince: stage === "not_now" ? ("2026-11-21" as LocalDate) : null,
    notNowWhy: stage === "not_now" ? "person" : null,
    note: "",
    steps: [],
    interviews: [],
    stageEnteredAt: at,
    lastActivityAt: at,
    createdAt: at,
  }
}

const asCard = (job: Job): BoardCard => ({
  id: job.id,
  version: job.version,
  number: job.number,
  stage: job.stage,
  role: job.role,
  company: job.company,
  deadline: job.deadline,
  cvPaperId: job.cvPaperId,
  appliedOn: job.appliedOn,
  followUpOn: job.followUpOn,
  replyBy: job.replyBy,
  closedOn: job.closedOn,
  closeReason: job.closeReason,
  notNowSince: job.notNowSince,
  createdAt: job.createdAt,
  stageEnteredAt: job.stageEnteredAt,
  lastActivityAt: job.lastActivityAt,
  rounds: [],
  cv: null,
})

/** The person's entry for a drop: a first application names a day, a return keeps it. */
function entryFor(to: StageId, card: { appliedOn: LocalDate | null }): StageEntry {
  if (to === "applied") {
    return {
      to,
      application: card.appliedOn ? "keep" : { appliedOn: clock.today, sentPaperId: null },
    }
  }
  if (to === "closed") return { to, reason: null }
  return { to } as StageEntry
}

type Ack = { readonly version: number; readonly prev: number }

/** The server: the real `job.move` over the person's jobs and one board version. */
class Server {
  version = 0
  readonly jobs = new Map<string, Job>()

  constructor(initial: readonly Job[]) {
    for (const job of initial) this.jobs.set(job.id, job)
  }

  move(jobId: string, entry: StageEntry, actor: Actor, commandId: string): Ack | null {
    const job = this.jobs.get(jobId)
    if (!job) return null
    const ctx = { clock, ids: idSourceFor(actor.userId, commandId as CommandId), actor }
    const res = jobMove.run(new Map([[jobId, job]]), { jobId: jobId as never, entry }, ctx)
    if (!res.ok) return null
    const prev = this.version
    const next = res.value.next.get(jobId)
    if (next) {
      this.version += 1
      this.jobs.set(jobId, { ...next, version: job.version + 1 })
    }
    return { version: this.version, prev }
  }

  board(): Board {
    return {
      version: this.version,
      zone: DEFAULT_ZONE,
      cards: [...this.jobs.values()].map(asCard),
      quietMoves: [],
    }
  }
}

type Interval = { stage: StageId; lo: number; hi: number | null }

/** Which stage each card held at each committed version. */
class History {
  version = 0
  private readonly intervals = new Map<string, Interval[]>()

  constructor(initial: readonly Job[]) {
    for (const job of initial) this.intervals.set(job.id, [{ stage: job.stage, lo: 0, hi: null }])
  }

  record(version: number, id: string, stage: StageId) {
    if (version !== this.version + 1) throw new Error(`history gap ${this.version} to ${version}`)
    this.version = version
    const list = this.intervals.get(id) ?? []
    const open = list[list.length - 1]
    if (open) open.hi = version - 1
    list.push({ stage, lo: version, hi: null })
  }

  of(id: string): readonly Interval[] {
    return this.intervals.get(id) ?? []
  }
}

type Violation = { kind: "unconfirmed" | "stale" | "overlay-lost" | "diverged"; detail: string }

/** The G2c frame check: each card's floor only rises, so a card never goes backwards. */
class FrameChecker {
  private readonly floor = new Map<string, number>()
  private readonly history: History
  constructor(history: History) {
    this.history = history
  }

  check(board: Board, pending: readonly BoardOp[]): Violation[] {
    const out: Violation[] = []
    const own = new Map<string, StageEntry>()
    for (const op of pending) if (op.kind === "move") own.set(op.jobId, op.entry)
    const V = this.history.version
    for (const card of board.cards) {
      const mine = own.get(card.id)
      // A return to Applied queued behind a first application that then failed cannot apply,
      // and the server refuses it too, so the card is checked like any other.
      const doomed = mine?.to === "applied" && mine.application === "keep" && !card.appliedOn
      if (mine && !doomed) {
        if (card.stage !== mine.to)
          out.push({ kind: "overlay-lost", detail: `${card.id} ${mine.to}` })
        continue
      }
      const low = this.floor.get(card.id) ?? 0
      let chosen: number | null = null
      for (const iv of this.history.of(card.id)) {
        if (iv.stage !== card.stage) continue
        const v = Math.max(low, iv.lo)
        if (v <= (iv.hi === null ? V : Math.min(iv.hi, V)) && (chosen === null || v < chosen)) {
          chosen = v
        }
      }
      if (chosen === null) {
        const ever = this.history.of(card.id).some((iv) => iv.stage === card.stage && iv.lo <= V)
        out.push({ kind: ever ? "stale" : "unconfirmed", detail: `${card.id} in ${card.stage}` })
      } else this.floor.set(card.id, chosen)
    }
    return out
  }
}

type Receive = (cache: BoardCache, board: Board) => BoardCache

/** The browser side: one command in flight at a time, as in the shared mutation scope. */
class Client {
  cache: BoardCache
  private inFlight = false
  private readonly io: { send(op: BoardOp): void; fetch(): void }
  private readonly frame: (cache: BoardCache) => void
  private readonly receive: Receive

  constructor(
    initial: Board,
    io: { send(op: BoardOp): void; fetch(): void },
    frame: (cache: BoardCache) => void,
    receive: Receive,
  ) {
    this.cache = startCache(initial)
    this.io = io
    this.frame = frame
    this.receive = receive
  }

  get idle() {
    return this.cache.pending.length === 0 && !this.inFlight
  }

  view(): Board {
    return shown(this.cache, clock, person)
  }

  intent(op: BoardOp) {
    this.cache = sent(this.cache, op)
    this.settle()
  }

  ack(op: BoardOp, ack: Ack) {
    this.inFlight = false
    this.cache = acked(this.cache, op.commandId, ack, clock, person)
    this.settle()
  }

  failure(op: BoardOp) {
    this.inFlight = false
    this.cache = failed(this.cache, op.commandId)
    this.settle()
  }

  snapshot(board: Board) {
    this.cache = this.receive(this.cache, board)
    this.settle()
  }

  private settle() {
    this.frame(this.cache)
    const head = this.cache.pending[0]
    if (!this.inFlight && head) {
      this.inFlight = true
      this.io.send(head)
      return
    }
    if (this.inFlight) return
    const next = drain(this.cache)
    this.cache = next.cache
    if (next.fetch) this.io.fetch()
  }
}

/** A discrete-event clock: events run in time order, ties in the order they were scheduled. */
class Sim {
  now = 0
  private seq = 0
  private events: { t: number; seq: number; fn: () => void }[] = []

  at(t: number, fn: () => void) {
    const ev = { t, seq: this.seq++, fn }
    const i = this.events.findIndex((e) => e.t > t)
    this.events.splice(i === -1 ? this.events.length : i, 0, ev)
  }

  after(delay: number, fn: () => void) {
    this.at(this.now + delay, fn)
  }

  drain() {
    while (this.events.length > 0) {
      const ev = this.events.shift()
      if (!ev) break
      this.now = ev.t
      ev.fn()
    }
  }
}

function runSequence(profile: Profile, index: number, receive: Receive): Violation[] {
  const rng = mulberry32(SEED * 1_000_003 + index)
  const int = (n: number) => Math.floor(rng() * n)
  const lat = () => int(MAX_LATENCY_MS + 1)
  const pick = <T>(xs: readonly T[]) => xs[int(xs.length)] as T

  const initial = Array.from({ length: CARDS }, (_, i) => newJob(i, pick(STAGE_IDS)))
  const server = new Server(initial)
  const history = new History(initial)
  const checker = new FrameChecker(history)
  const sim = new Sim()
  const violations: Violation[] = []
  const failing = new Set<string>()

  const commit = (jobId: string, entry: StageEntry, ack: Ack | null) => {
    if (ack && ack.version > ack.prev) history.record(ack.version, jobId, entry.to)
  }

  const client: Client = new Client(
    server.board(),
    {
      send(op) {
        sim.after(lat(), () => {
          if (op.kind !== "move") throw new Error("the harness sends moves only")
          const ack = failing.has(op.commandId)
            ? null
            : server.move(op.jobId, op.entry, person, op.commandId)
          commit(op.jobId, op.entry, ack)
          sim.after(lat(), () => (ack ? client.ack(op, ack) : client.failure(op)))
        })
      },
      fetch() {
        sim.after(lat(), () => {
          const board = server.board()
          sim.after(lat(), () => client.snapshot(board))
        })
      },
    },
    (cache) => violations.push(...checker.check(shown(cache, clock, person), cache.pending)),
    receive,
  )

  const userMoves = 6 + int(9)
  for (let i = 0; i < userMoves; i++) {
    const commandId = `5e000000-0000-4000-8000-${String(i).padStart(12, "0")}` as CommandId
    const jobId = pick(initial).id
    const to = pick(STAGE_IDS)
    if (rng() < FAILURE_RATE) failing.add(commandId)
    sim.at(int(profile.userWindowMs + 1), () => {
      const card = client.view().cards.find((c) => c.id === jobId)
      if (card) client.intent({ kind: "move", commandId, jobId, entry: entryFor(to, card) })
    })
  }

  const coachMoves = int(profile.maxCoach + 1)
  for (let i = 0; i < coachMoves; i++) {
    const commandId = `c0000000-0000-4000-8000-${String(i).padStart(12, "0")}`
    const jobId = pick(initial).id
    const to = pick(STAGE_IDS)
    const lost = rng() < PULSE_LOSS_RATE
    const pulseLatency = lat()
    sim.at(int(profile.coachWindowMs + 1), () => {
      const job = server.jobs.get(jobId)
      if (!job) return
      const entry = entryFor(to, job)
      commit(jobId, entry, server.move(jobId, entry, coach, commandId))
      const board = server.board()
      if (!lost) sim.after(pulseLatency, () => client.snapshot(board))
    })
  }

  const focuses = int(profile.maxFocus + 1)
  for (let i = 0; i < focuses; i++) {
    sim.at(int(profile.focusWindowMs + 1), () => {
      const board = server.board()
      sim.after(lat(), () => client.snapshot(board))
    })
  }

  sim.drain()

  if (!client.idle) violations.push({ kind: "diverged", detail: "client not idle after drain" })
  const truth = server.board()
  if (client.cache.sync.lastKnown === truth.version) {
    for (const card of client.view().cards) {
      const want = truth.cards.find((c) => c.id === card.id)?.stage
      if (card.stage !== want) violations.push({ kind: "diverged", detail: `${card.id}` })
    }
  }
  return violations
}

function violating(profile: Profile, receive: Receive): number {
  let count = 0
  for (let i = 0; i < SEQUENCES; i++) if (runSequence(profile, i, receive).length > 0) count++
  return count
}

/** The bug the gate's first rule had in idle sequences: any idle snapshot applies. */
const appliesAnyIdleSnapshot: Receive = (cache, board) =>
  cache.pending.length > 0
    ? { ...cache, refetch: true }
    : { ...cache, confirmed: board, sync: { ...cache.sync, lastKnown: board.version } }

describe("G2c snap-back harness, seed 20261129", () => {
  it.each(Object.keys(PROFILES) as (keyof typeof PROFILES)[])(
    "%s profile: no card ever snaps back in 1,000 sequences",
    (name) => {
      expect(violating(PROFILES[name], received)).toBe(0)
    },
  )

  it("catches a rule that applies stale snapshots", () => {
    expect(violating(PROFILES.idle, appliesAnyIdleSnapshot)).toBeGreaterThan(0)
  })
})

describe("the W5.18 draft", () => {
  const jobs = [newJob(0, "maybe"), newJob(1, "interview")]
  const board: Board = { version: 4, zone: DEFAULT_ZONE, cards: jobs.map(asCard), quietMoves: [] }
  const id = cardId(0)
  const draft: AppliedDraft = { jobId: id, appliedOn: clock.today }
  const stageOf = (b: Board) => b.cards.find((c) => c.id === id)?.stage

  it("holds the card in Applied through a refetch, and Cancel returns it", () => {
    let cache = startCache(board)
    cache = received(cache, { ...board, version: 5 })
    expect(stageOf(withDraft(shown(cache, clock, person), draft))).toBe("applied")
    expect(stageOf(withDraft(shown(cache, clock, person), null))).toBe("maybe")
  })

  it("hands the card to the queue on Mark as applied, with no frame in between", () => {
    const commandId = "6f000000-0000-4000-8000-000000000001" as CommandId
    const op: BoardOp = {
      kind: "move",
      commandId,
      jobId: id,
      entry: { to: "applied", application: { appliedOn: clock.today, sentPaperId: null } },
    }
    let cache = sent(startCache(board), op)
    expect(stageOf(shown(cache, clock, person))).toBe("applied")
    cache = received(cache, board)
    expect(stageOf(shown(cache, clock, person))).toBe("applied")
    cache = acked(cache, commandId, { version: 5, prev: 4 }, clock, person)
    expect(stageOf(cache.confirmed)).toBe("applied")
    expect(drain(cache).fetch).toBe(true)
  })
})
