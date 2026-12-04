import { describe, expect, it } from "vitest"
import { BOARD_DAY, fixtureCards } from "../../../tests/fixtures/apply.ts"
import w54 from "../../../tests/fixtures/apply-w5-4.json" with { type: "json" }
import w57 from "../../../tests/fixtures/apply-w5-7.json" with { type: "json" }
import {
  ApplySearch,
  BoardFilter,
  companiesOf,
  filterCards,
  isFiltering,
  shownStage,
} from "./filter.ts"
import type { BoardCard } from "./job.ts"

const board = fixtureCards(w54)
const numbers = (filter: BoardFilter, cards: readonly BoardCard[] = board) =>
  filterCards(cards, filter, BOARD_DAY)
    .map((c) => c.number)
    .sort((a, b) => a - b)

describe("board filters (W5.9)", () => {
  it("shows every job with no chip on", () => {
    expect(isFiltering({})).toBe(false)
    expect(numbers({})).toHaveLength(board.length)
  })

  it("Deadline soon leaves the two Maybe? jobs closing within a week", () => {
    expect(numbers({ deadline: true })).toEqual([12, 14])
  })

  it("Deadline soon leaves out a passed deadline and one more than a week out", () => {
    const at = (n: number) => board.find((c) => c.number === n) as BoardCard
    const passed = { ...at(12), deadline: "2026-11-28" as BoardCard["deadline"] }
    const later = { ...at(14), deadline: "2026-12-07" as BoardCard["deadline"] }
    expect(numbers({ deadline: true }, [passed, later])).toEqual([])
  })

  it("Company matches the name without marks or case", () => {
    expect(numbers({ company: "Lumière" })).toEqual([11, 12])
    expect(numbers({ company: "lumiere" })).toEqual([11, 12])
    expect(companiesOf(board)).toEqual([
      "Kite Studio",
      "Lotus Bank",
      "Lumière",
      "Nami Labs",
      "Orchard Pay",
    ])
  })

  it("Needs a CV leaves Maybe? jobs with no CV or a deleted one", () => {
    expect(numbers({ cv: true })).toEqual([14])
    const deleted = {
      ...(board.find((c) => c.number === 9) as BoardCard),
      cv: { deleted: true } as const,
    }
    expect(numbers({ cv: true }, [deleted])).toEqual([9])
  })

  it("Quiet 7+ days leaves Maybe? and Applied jobs a week or more without activity", () => {
    const quiet = numbers({ quiet: true }, fixtureCards(w57))
    expect(quiet.length).toBeGreaterThan(0)
    for (const card of fixtureCards(w57).filter((c) => quiet.includes(c.number))) {
      expect(["maybe", "applied"]).toContain(card.stage)
    }
    expect(numbers({ quiet: true })).toEqual([9])
  })

  it("combines chips so each one narrows the board", () => {
    expect(numbers({ deadline: true, cv: true })).toEqual([14])
    expect(numbers({ deadline: true, company: "Lumière" })).toEqual([12])
    expect(numbers({ deadline: true, quiet: true })).toEqual([])
  })

  it("reads chips from the URL and drops a malformed one", () => {
    expect(BoardFilter.parse({ deadline: true, company: "Nami Labs" })).toEqual({
      deadline: true,
      company: "Nami Labs",
    })
    expect(BoardFilter.parse({ deadline: "soon", company: "" })).toEqual({})
  })
})

describe("the Apply URL's stage", () => {
  it("opens on Maybe? when the URL names no stage", () => {
    const search = ApplySearch.parse({})
    expect(search.stage).toBeUndefined()
    expect(shownStage(search)).toBe("maybe")
  })

  it("keeps a known stage", () => {
    expect(shownStage(ApplySearch.parse({ stage: "interview" }))).toBe("interview")
  })

  it("drops an unknown or malformed stage and keeps the filter chips", () => {
    for (const stage of ["Interview", "nope", 3, ["offer"]]) {
      const search = ApplySearch.parse({ stage, quiet: true })
      expect(search).toEqual({ stage: undefined, quiet: true })
      expect(shownStage(search)).toBe("maybe")
    }
  })

  it("is not a filter", () => {
    expect(isFiltering(ApplySearch.parse({ stage: "offer" }))).toBe(false)
  })
})
