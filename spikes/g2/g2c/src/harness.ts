import { createHash } from "node:crypto"
import { ClientModel, type Bug, type ClientStats, type Rule } from "./client.ts"
import { STAGES, type Ack, type Card, type MoveCommand, type Snapshot, type Stage } from "./domain.ts"
import { FrameChecker, History, type Violation } from "./invariant.ts"

export type Params = {
  serverUrl: string
  seed: number
  bug: Bug | null
  rule: Rule
  realtime: boolean
  tag: string
  maxLatencyMs: number
  cards: number
  failureRate: number
  pulseLossRate: number
  profile: Profile
}

export const DEFAULTS = {
  maxLatencyMs: 800,
  cards: 12,
  failureRate: 0.08,
  pulseLossRate: 0.2,
}

export const PROFILES = {
  busy: { userWindowMs: 3000, coachWindowMs: 3500, focusWindowMs: 4000, maxCoach: 4, maxFocus: 5 },
  idle: { userWindowMs: 3000, coachWindowMs: 15000, focusWindowMs: 15000, maxCoach: 8, maxFocus: 10 },
} as const
export type ProfileName = keyof typeof PROFILES
export type Profile = (typeof PROFILES)[ProfileName]

export function mulberry32(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Event = { t: number; seq: number; label: string; fn: () => Promise<void> | void }

class Sim {
  now = 0
  private seq = 0
  private events: Event[] = []
  constructor(private realtime: boolean) {}

  at(t: number, label: string, fn: Event["fn"]) {
    this.events.push({ t, seq: this.seq++, label, fn })
  }

  after(delay: number, label: string, fn: Event["fn"]) {
    this.at(this.now + delay, label, fn)
  }

  async drain(log: string[]) {
    const start = performance.now()
    while (this.events.length > 0) {
      let best = 0
      for (let i = 1; i < this.events.length; i++) {
        const a = this.events[i]
        const b = this.events[best]
        if (a.t < b.t || (a.t === b.t && a.seq < b.seq)) best = i
      }
      const [ev] = this.events.splice(best, 1)
      if (this.realtime) {
        const wait = ev.t - (performance.now() - start)
        if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      }
      this.now = ev.t
      log.push(`${ev.t}ms ${ev.label}`)
      await ev.fn()
    }
  }
}

export type SeqResult = {
  index: number
  violations: Violation[]
  frames: number
  stats: ClientStats
  coachMoves: number
  userMoves: number
  digest: string
  log: string[]
}

async function call<T>(url: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(url, init)
  return { status: res.status, body: (await res.json()) as T }
}

const post = (url: string, body: unknown) =>
  call<any>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })

export async function runSequence(p: Params, index: number): Promise<SeqResult> {
  const rng = mulberry32(p.seed * 1_000_003 + index)
  const int = (n: number) => Math.floor(rng() * n)
  const lat = () => int(p.maxLatencyMs + 1)
  const pick = <T>(xs: readonly T[]) => xs[int(xs.length)]

  const user = `${p.tag}-${p.seed}-${index}`
  const initial: Card[] = Array.from({ length: p.cards }, (_, i) => ({
    id: `c${String(i).padStart(2, "0")}`,
    stage: pick(STAGES),
  }))
  await post(`${p.serverUrl}/seed`, { user, cards: initial })

  const history = new History(initial)
  const checker = new FrameChecker(history)
  const sim = new Sim(p.realtime)
  const log: string[] = []
  const violations: Violation[] = []
  const hash = createHash("sha256")
  const failing = new Set<string>()

  const checkSnapshot = (snap: Snapshot, what: string) => {
    if (!history.matches(snap)) {
      violations.push({
        kind: "server-mismatch",
        time: sim.now,
        reason: what,
        detail: `${what} at version ${snap.version} does not equal the committed history`,
      })
    }
  }

  const client = new ClientModel(
    { version: 0, cards: initial },
    {
      send(cmd) {
        sim.after(lat(), `request ${cmd.commandId}`, async () => {
          const res = await post(`${p.serverUrl}/command`, {
            user,
            actor: "user",
            ...cmd,
            injectFailure: failing.has(cmd.commandId),
          })
          if (res.status === 200) {
            const ack = res.body as Ack
            if (ack.prev !== history.version) {
              violations.push({
                kind: "server-mismatch",
                time: sim.now,
                reason: "ack",
                detail: `ack.prev ${ack.prev} but committed version was ${history.version}`,
              })
            }
            history.record(ack.version, cmd.cardId, cmd.to)
            sim.after(lat(), `ack ${cmd.commandId} v${ack.version}`, () => client.onAck(ack))
          } else {
            sim.after(lat(), `failure ${cmd.commandId}`, () => client.onFailure())
          }
        })
      },
      fetchBoard(source) {
        sim.after(lat(), `fetch(${source})`, async () => {
          const snap = (await call<Snapshot>(`${p.serverUrl}/board?user=${user}`)).body
          checkSnapshot(snap, `snapshot:${source}`)
          sim.after(lat(), `snapshot:${source} v${snap.version}`, () => client.onSnapshot(snap, source))
        })
      },
    },
    (frame) => {
      const found = checker.check(sim.now, frame.reason, frame.cache, frame.pending)
      violations.push(...found)
      hash.update(`${sim.now}|${frame.reason}|${frame.cache.map((c) => STAGES.indexOf(c.stage)).join("")}\n`)
    },
    p.bug,
    p.rule,
  )

  const userMoves = 6 + int(9)
  for (let i = 0; i < userMoves; i++) {
    const cmd: MoveCommand = { commandId: `u${i}`, cardId: pick(initial).id, to: pick(STAGES) as Stage }
    if (rng() < p.failureRate) failing.add(cmd.commandId)
    sim.at(int(p.profile.userWindowMs + 1), `intent ${cmd.commandId} ${cmd.cardId}->${cmd.to}`, () => client.intent(cmd))
  }

  let coachMoves = 0
  const coachN = int(p.profile.maxCoach + 1)
  for (let i = 0; i < coachN; i++) {
    const cmd: MoveCommand = { commandId: `k${i}`, cardId: pick(initial).id, to: pick(STAGES) as Stage }
    const lost = rng() < p.pulseLossRate
    const pulseLat = lat()
    sim.at(int(p.profile.coachWindowMs + 1), `coach ${cmd.cardId}->${cmd.to}`, async () => {
      const res = await post(`${p.serverUrl}/command`, { user, actor: "coach", ...cmd })
      const ack = res.body as Ack
      history.record(ack.version, cmd.cardId, cmd.to)
      coachMoves++
      const snap = (await call<Snapshot>(`${p.serverUrl}/board?user=${user}`)).body
      checkSnapshot(snap, "snapshot:pulse")
      if (!lost) sim.after(pulseLat, `snapshot:pulse v${snap.version}`, () => client.onSnapshot(snap, "pulse"))
    })
  }

  const focusN = int(p.profile.maxFocus + 1)
  for (let i = 0; i < focusN; i++) sim.at(int(p.profile.focusWindowMs + 1), "focus", () => client.focus())

  await sim.drain(log)

  if (!client.idle) {
    violations.push({ kind: "silent-divergence", time: sim.now, reason: "end", detail: "client not idle after drain" })
  }
  const truth = (await call<Snapshot>(`${p.serverUrl}/board?user=${user}`)).body
  if (client.version === truth.version) {
    for (const c of client.cache) {
      const want = truth.cards.find((t) => t.id === c.id)!.stage
      if (c.stage !== want) {
        violations.push({
          kind: "silent-divergence",
          time: sim.now,
          reason: "end",
          cardId: c.id,
          shown: c.stage,
          detail: `client believes it is at version ${client.version} (the server's latest) but shows ${c.id} in ${c.stage}; server has ${want}`,
        })
      }
    }
  }

  return {
    index,
    violations,
    frames: checker.frames,
    stats: client.stats,
    coachMoves,
    userMoves,
    digest: hash.digest("hex"),
    log,
  }
}
