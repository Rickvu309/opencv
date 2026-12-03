import { describe, expect, it } from "vitest"
import { ClientModel, type Rule } from "../src/client.ts"
import type { Card, Snapshot } from "../src/domain.ts"
import { FrameChecker, History, type Violation } from "../src/invariant.ts"

function crossedRefetches(rule: Rule) {
  const initial: Card[] = [{ id: "a", stage: "maybe" }]
  const history = new History(initial)
  const checker = new FrameChecker(history)
  const violations: Violation[] = []
  const client = new ClientModel(
    { version: 0, cards: initial },
    { send() {}, fetchBoard() {} },
    (f) => violations.push(...checker.check(0, f.reason, f.cache, f.pending)),
    null,
    rule,
  )
  history.record(1, "a", "applied")
  const older: Snapshot = { version: 1, cards: [{ id: "a", stage: "applied" }] }
  history.record(2, "a", "interview")
  const newer: Snapshot = { version: 2, cards: [{ id: "a", stage: "interview" }] }
  client.onSnapshot(newer, "pulse")
  client.onSnapshot(older, "refetch")
  return { violations, shown: client.cache[0].stage }
}

describe("two refetches that cross in flight while the client is idle", () => {
  it("literal rule applies the older one and the board goes backwards", () => {
    const r = crossedRefetches("literal")
    expect(r.shown).toBe("applied")
    expect(r.violations.map((v) => v.kind)).toEqual(["stale-regression"])
  })

  it("advance rule drops the older one and the board stays at v2", () => {
    const r = crossedRefetches("advance")
    expect(r.shown).toBe("interview")
    expect(r.violations).toEqual([])
  })
})
