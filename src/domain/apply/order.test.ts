import { describe, expect, it } from "vitest"
import w53 from "../../../tests/fixtures/apply-w5-3.json" with { type: "json" }
import w57 from "../../../tests/fixtures/apply-w5-7.json" with { type: "json" }
import w516 from "../../../tests/fixtures/apply-w5-16.json" with { type: "json" }
import { BOARD_DAY, fixtureCards } from "../../../tests/fixtures/apply.ts"
import { columnsOf, defaultExpanded } from "./order.ts"
import { STAGES } from "./stages.ts"

const numbers = (fixture: Parameters<typeof fixtureCards>[0]) => {
  const columns = columnsOf(fixtureCards(fixture), BOARD_DAY)
  return Object.fromEntries(STAGES.map((s) => [s.id, columns[s.id].map((c) => c.number)]))
}

describe("order inside a column", () => {
  it("draws W5.3: the closing deadline first, then the latest activity", () => {
    expect(numbers(w53)).toEqual({
      not_now: [3, 2, 1],
      maybe: [12, 14, 9],
      applied: [8, 10, 6, 11],
      interview: [7, 5],
      offer: [],
      closed: [4, 13],
    })
  })

  it("draws W5.7: the follow-up due today leads Applied", () => {
    expect(numbers(w57).applied).toEqual([11, 10, 8, 6])
  })

  it("draws W5.16: the nearest interview leads, the offer stands alone", () => {
    expect(numbers(w516)).toMatchObject({ interview: [7, 5], offer: [15] })
  })

  it("passes an interview round once it starts", () => {
    const fourDaysOn = { ...BOARD_DAY, now: "2026-12-03T03:30:00.000Z" as typeof BOARD_DAY.now }
    const columns = columnsOf(fixtureCards(w53), fourDaysOn)
    expect(columns.interview.map((c) => c.number)).toEqual([5, 7])
  })
})

describe("columns open by default", () => {
  it("opens Maybe? and the stage with the soonest dated item", () => {
    expect(defaultExpanded(fixtureCards(w53), BOARD_DAY)).toEqual(["maybe", "interview"])
    expect(defaultExpanded(fixtureCards(w57), BOARD_DAY)).toEqual(["maybe", "applied"])
  })

  it("opens only Maybe? on an empty board", () => {
    expect(defaultExpanded([], BOARD_DAY)).toEqual(["maybe"])
  })
})
