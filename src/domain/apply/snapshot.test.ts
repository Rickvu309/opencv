import { describe, expect, it } from "vitest"
import {
  type BoardSync,
  appliedAck,
  appliedSnapshot,
  decideAck,
  decideSnapshot,
  startSync,
} from "./snapshot.ts"

describe("decideSnapshot", () => {
  it("applies a snapshot at or above the floor when nothing is pending", () => {
    expect(decideSnapshot(startSync(4), { version: 4 })).toEqual({ apply: true })
    expect(decideSnapshot(startSync(4), { version: 6 })).toEqual({ apply: true })
  })

  it("drops an older snapshot, and any snapshot while a command is pending", () => {
    expect(decideSnapshot(startSync(4), { version: 3 })).toEqual({
      apply: false,
      refetch: "after-drain",
    })
    expect(decideSnapshot({ ...startSync(4), pending: 1 }, { version: 9 })).toMatchObject({
      apply: false,
    })
  })

  it("drops the older of two refetches that cross in flight (G2c)", () => {
    let sync = startSync(0)
    const shown: number[] = []
    for (const version of [2, 1]) {
      if (!decideSnapshot(sync, { version }).apply) continue
      sync = appliedSnapshot(sync, version)
      shown.push(version)
    }
    expect(shown).toEqual([2])
  })
})

describe("decideAck", () => {
  it("refetches when idle if another writer slipped in between", () => {
    const sync = startSync(5)
    expect(decideAck(sync, { version: 6, prev: 5 })).toEqual({ refetch: "never" })
    expect(decideAck(sync, { version: 8, prev: 7 })).toEqual({ refetch: "when-idle" })
  })
})

/**
 * A seeded replay of the G2c harness: commands, acknowledgements and refetches that land
 * in random order. It counts the times the board went back to an older version.
 */
function regressions(raiseFloorOnSnapshot: boolean, seed: number): number {
  let state = seed
  const random = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return state / 2_147_483_648
  }
  let server = 0
  let sync: BoardSync = startSync(0)
  let shown = 0
  let backwards = 0
  const acks: { version: number; prev: number }[] = []
  const inFlight: number[] = []
  for (let step = 0; step < 60; step++) {
    const roll = random()
    if (roll < 0.2) {
      server += 1
      acks.push({ version: server, prev: server - 1 })
      sync = { ...sync, pending: sync.pending + 1 }
    } else if (roll < 0.35 && acks.length > 0) {
      const ack = acks.shift() as { version: number }
      sync = appliedAck(sync, ack.version)
      shown = ack.version
    } else if (roll < 0.45) {
      server += 1
    } else if (roll < 0.75) {
      inFlight.push(server)
    } else if (inFlight.length > 0) {
      const at = Math.floor(random() * inFlight.length)
      const [version] = inFlight.splice(at, 1) as [number]
      if (!decideSnapshot(sync, { version }).apply) continue
      if (version < shown) backwards += 1
      shown = version
      sync = raiseFloorOnSnapshot ? appliedSnapshot(sync, version) : { ...sync, lastKnown: version }
    }
  }
  return backwards
}

describe("the floor rule over 1,000 seeded sequences", () => {
  const seeds = Array.from({ length: 1000 }, (_, i) => 20_261_129 + i)

  it("never shows an older board when every applied version raises the floor", () => {
    expect(seeds.filter((s) => regressions(true, s) > 0)).toEqual([])
  })

  it("goes backwards when only acknowledgements raise the floor, as G2c found", () => {
    expect(seeds.filter((s) => regressions(false, s) > 0).length).toBeGreaterThan(0)
  })
})
