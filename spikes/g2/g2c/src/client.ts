import { decideAck, decideSnapshot, type ClientVersions } from "./decide.ts"
import { run, type Ack, type Card, type MoveCommand, type Snapshot } from "./domain.ts"

export const BUGS = [
  "stale-snapshots",
  "ignore-pending",
  "ignore-version",
  "no-gap-refetch",
  "ack-clobbers-pending",
] as const
export type Bug = (typeof BUGS)[number]

export const RULES = ["literal", "advance"] as const
export type Rule = (typeof RULES)[number]

export type SnapshotSource = "refetch" | "focus" | "pulse"

export type Io = {
  send(cmd: MoveCommand): void
  fetchBoard(source: SnapshotSource): void
}

export type Frame = { reason: string; cache: Card[]; pending: MoveCommand[] }

export type ClientStats = {
  snapshotsApplied: number
  snapshotsDroppedPending: number
  snapshotsDroppedStale: number
  gapAcks: number
  gapRefetches: number
  failures: number
  dropRefetches: number
}

function merge(cards: Card[], touched: Card[]): Card[] {
  const byId = new Map(touched.map((c) => [c.id, c]))
  return cards.map((c) => byId.get(c.id) ?? c)
}

export class ClientModel {
  cache: Card[]
  private confirmed: Card[]
  private lastAcked: number
  private lastKnown: number
  private queue: MoveCommand[] = []
  private inFlight = false
  private refetchWanted = false
  readonly stats: ClientStats = {
    snapshotsApplied: 0,
    snapshotsDroppedPending: 0,
    snapshotsDroppedStale: 0,
    gapAcks: 0,
    gapRefetches: 0,
    failures: 0,
    dropRefetches: 0,
  }

  constructor(
    initial: Snapshot,
    private io: Io,
    private onFrame: (f: Frame) => void,
    private bug: Bug | null = null,
    private rule: Rule = "advance",
  ) {
    this.cache = initial.cards
    this.confirmed = initial.cards
    this.lastAcked = initial.version
    this.lastKnown = initial.version
  }

  get version(): number {
    return this.lastKnown
  }

  get idle(): boolean {
    return this.queue.length === 0 && !this.inFlight
  }

  private versions(): ClientVersions {
    return { lastAcked: this.lastAcked, lastKnown: this.lastKnown, pending: this.queue.length }
  }

  private frame(reason: string) {
    this.onFrame({ reason, cache: this.cache, pending: [...this.queue] })
  }

  intent(cmd: MoveCommand) {
    this.queue.push(cmd)
    this.cache = run(this.cache, cmd)
    this.frame("intent")
    this.pump()
  }

  onAck(ack: Ack) {
    const gap = decideAck(this.versions(), ack)
    this.queue.shift()
    this.inFlight = false
    this.lastAcked = Math.max(this.lastAcked, ack.version)
    this.lastKnown = ack.version
    this.confirmed = merge(this.confirmed, ack.cards)
    const merged = merge(this.cache, ack.cards)
    this.cache = this.bug === "ack-clobbers-pending" ? merged : this.queue.reduce(run, merged)
    if (gap.refetch === "when-idle" && this.bug !== "no-gap-refetch") {
      this.stats.gapAcks++
      this.refetchWanted = true
    }
    this.frame("ack")
    this.pump()
  }

  onFailure() {
    this.stats.failures++
    this.queue.shift()
    this.inFlight = false
    this.cache = this.queue.reduce(run, this.confirmed)
    this.frame("rollback")
    this.pump()
  }

  focus() {
    this.io.fetchBoard("focus")
  }

  onSnapshot(snap: Snapshot, source: SnapshotSource) {
    const v = this.versions()
    let apply: boolean
    if (this.bug === "stale-snapshots") apply = true
    else if (this.bug === "ignore-pending") apply = snap.version >= v.lastAcked
    else if (this.bug === "ignore-version") apply = v.pending === 0
    else apply = decideSnapshot(v, snap).apply

    if (apply) {
      this.stats.snapshotsApplied++
      this.cache = snap.cards
      this.confirmed = snap.cards
      this.lastKnown = snap.version
      if (this.rule === "advance") this.lastAcked = Math.max(this.lastAcked, snap.version)
      this.frame(`snapshot:${source}`)
    } else {
      if (v.pending > 0) this.stats.snapshotsDroppedPending++
      else this.stats.snapshotsDroppedStale++
      this.stats.dropRefetches++
      this.refetchWanted = true
    }
    this.pump()
  }

  private pump() {
    if (!this.inFlight && this.queue.length > 0) {
      this.inFlight = true
      this.io.send(this.queue[0])
      return
    }
    if (this.idle && this.refetchWanted) {
      this.refetchWanted = false
      this.stats.gapRefetches++
      this.io.fetchBoard("refetch")
    }
  }
}
