import { type Card, type MoveCommand, type Snapshot, type Stage } from "./domain.ts"

type Interval = { stage: Stage; lo: number; hi: number | null }

export class History {
  private intervals = new Map<string, Interval[]>()
  version = 0
  private log: { version: number; cardId: string; to: Stage }[] = []

  constructor(initial: Card[]) {
    for (const c of initial) this.intervals.set(c.id, [{ stage: c.stage, lo: 0, hi: null }])
  }

  record(version: number, cardId: string, to: Stage) {
    if (version !== this.version + 1) throw new Error(`history gap: ${this.version} -> ${version}`)
    this.version = version
    this.log.push({ version, cardId, to })
    const list = this.intervals.get(cardId)!
    const open = list[list.length - 1]
    open.hi = version - 1
    list.push({ stage: to, lo: version, hi: null })
  }

  stateAt(v: number): Map<string, Stage> {
    const out = new Map<string, Stage>()
    for (const [id, list] of this.intervals) {
      const hit = list.find((i) => i.lo <= v && (i.hi === null || i.hi >= v))!
      out.set(id, hit.stage)
    }
    return out
  }

  intervalsOf(id: string): Interval[] {
    return this.intervals.get(id)!
  }

  matches(snap: Snapshot): boolean {
    const s = this.stateAt(snap.version)
    return snap.version <= this.version && snap.cards.every((c) => s.get(c.id) === c.stage)
  }
}

export type Violation = {
  kind: "unconfirmed" | "stale-regression" | "overlay-lost" | "server-mismatch" | "silent-divergence"
  time: number
  reason: string
  cardId?: string
  shown?: Stage
  detail: string
}

export class FrameChecker {
  private floor = new Map<string, number>()
  frames = 0

  constructor(private history: History) {}

  check(time: number, reason: string, cache: Card[], pending: MoveCommand[]): Violation[] {
    this.frames++
    const out: Violation[] = []
    const V = this.history.version
    const lastPending = new Map<string, MoveCommand>()
    for (const p of pending) lastPending.set(p.cardId, p)
    for (const card of cache) {
      const own = lastPending.get(card.id)
      if (own) {
        if (card.stage !== own.to) {
          out.push({
            kind: "overlay-lost",
            time,
            reason,
            cardId: card.id,
            shown: card.stage,
            detail: `card ${card.id} has own pending move to ${own.to} but frame shows ${card.stage}`,
          })
        }
        continue
      }
      const L = this.floor.get(card.id) ?? 0
      let chosen: number | null = null
      for (const iv of this.history.intervalsOf(card.id)) {
        if (iv.stage !== card.stage) continue
        const hi = iv.hi === null ? V : Math.min(iv.hi, V)
        const v = Math.max(L, iv.lo)
        if (v <= hi) {
          chosen = chosen === null ? v : Math.min(chosen, v)
        }
      }
      if (chosen === null) {
        const everConfirmed = this.history.intervalsOf(card.id).some((iv) => iv.stage === card.stage && iv.lo <= V)
        out.push({
          kind: everConfirmed ? "stale-regression" : "unconfirmed",
          time,
          reason,
          cardId: card.id,
          shown: card.stage,
          detail: `card ${card.id} shown in ${card.stage}; server never had it there at a version in [${L}, ${V}]${everConfirmed ? " (it did earlier, so the board went backwards)" : ""}`,
        })
      } else {
        this.floor.set(card.id, chosen)
      }
    }
    return out
  }
}
