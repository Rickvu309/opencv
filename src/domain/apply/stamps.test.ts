import { describe, expect, it } from "vitest"
import { BOARD_DAY, fixtureCards } from "../../../tests/fixtures/apply.ts"
import w53 from "../../../tests/fixtures/apply-w5-3.json" with { type: "json" }
import w57 from "../../../tests/fixtures/apply-w5-7.json" with { type: "json" }
import w516 from "../../../tests/fixtures/apply-w5-16.json" with { type: "json" }
import { DEFAULT_ZONE, type Instant, type LocalDate, clockAt } from "../time.ts"
import type { BoardCard } from "./job.ts"
import { boardStamp, cardEvent, detailStamp } from "./stamps.ts"

const at = (iso: string) => clockAt(iso as Instant, DEFAULT_ZONE)
// 23:59 on Thursday 3 December and 00:01 on Friday 4 December, Ho Chi Minh time.
const beforeMidnight = at("2026-12-03T16:59:00.000Z")
const afterMidnight = at("2026-12-03T17:01:00.000Z")

const maybe = (deadline: string): BoardCard => ({
  ...(fixtureCards(w53).find((c) => c.number === 12) as BoardCard),
  deadline: deadline as LocalDate,
  lastActivityAt: "2026-12-03T02:00:00.000Z" as Instant,
})
const byNumber = (cards: BoardCard[]) => (n: number) =>
  cards.find((c) => c.number === n) as BoardCard

describe("Closes in", () => {
  it("counts calendar days in Ho Chi Minh City and drops one at local midnight", () => {
    const card = maybe("2026-12-06")
    expect(boardStamp(card, beforeMidnight)).toEqual({ kind: "closes_in", days: 3 })
    expect(boardStamp(card, afterMidnight)).toEqual({ kind: "closes_in", days: 2 })
  })

  it("reads today, tomorrow and passed around midnight", () => {
    expect(boardStamp(maybe("2026-12-03"), beforeMidnight)).toEqual({ kind: "closes_in", days: 0 })
    expect(boardStamp(maybe("2026-12-04"), beforeMidnight)).toEqual({ kind: "closes_in", days: 1 })
    expect(boardStamp(maybe("2026-12-04"), afterMidnight)).toEqual({ kind: "closes_in", days: 0 })
    expect(boardStamp(maybe("2026-12-03"), afterMidnight)).toEqual({ kind: "deadline_passed" })
  })

  it("shows at 7 days and not at 8", () => {
    expect(boardStamp(maybe("2026-12-10"), beforeMidnight)).toEqual({ kind: "closes_in", days: 7 })
    expect(boardStamp(maybe("2026-12-11"), beforeMidnight)).toBeNull()
    expect(boardStamp(maybe("2026-12-11"), afterMidnight)).toEqual({ kind: "closes_in", days: 7 })
  })
})

describe("the W5 boards", () => {
  it("stamps W5.3: closes in 3, quiet for 9, nothing on a fresh job", () => {
    const card = byNumber(fixtureCards(w53))
    expect(boardStamp(card(12), BOARD_DAY)).toEqual({ kind: "closes_in", days: 3 })
    expect(boardStamp(card(9), BOARD_DAY)).toEqual({ kind: "quiet_for", days: 9 })
    expect(boardStamp(card(14), BOARD_DAY)).toBeNull()
    expect(boardStamp(card(4), BOARD_DAY)).toEqual({ kind: "closed_badge" })
  })

  it("draws W5.7: follow up today, and the warning from day 21 replaces the quiet stamp", () => {
    const card = byNumber(fixtureCards(w57))
    expect(cardEvent(card(11), BOARD_DAY)).toEqual({ kind: "follow_up_today" })
    expect(boardStamp(card(11), BOARD_DAY)).toEqual({ kind: "quiet_for", days: 9 })
    expect(cardEvent(card(6), BOARD_DAY)).toEqual({ kind: "moves_to_not_now", days: 9 })
    expect(boardStamp(card(6), BOARD_DAY)).toBeNull()
    expect(cardEvent(card(10), BOARD_DAY)).toBeNull()
  })

  it("draws W5.16: the offer stamp, reply by Sunday 6 December and the job page's countdowns", () => {
    const card = byNumber(fixtureCards(w516))
    expect(boardStamp(card(15), BOARD_DAY)).toEqual({ kind: "offer_badge" })
    expect(cardEvent(card(15), BOARD_DAY)).toEqual({
      kind: "reply_by",
      date: "2026-12-06",
      urgent: true,
    })
    expect(detailStamp(card(15), BOARD_DAY)).toEqual({ kind: "reply_in", days: 7 })
    expect(detailStamp(card(7), BOARD_DAY)).toEqual({ kind: "interview_in", days: 4 })
    expect(cardEvent(card(5), BOARD_DAY)).toMatchObject({ kind: "next_round", round: 2 })
  })
})
