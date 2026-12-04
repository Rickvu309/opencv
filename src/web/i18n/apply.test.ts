import { describe, expect, it } from "vitest"
import { BOARD_DAY, fixtureCards } from "../../../tests/fixtures/apply.ts"
import w516 from "../../../tests/fixtures/apply-w5-16.json" with { type: "json" }
import type { BoardCard } from "../../domain/apply/job.ts"
import { boardStamp, detailStamp } from "../../domain/apply/stamps.ts"
import { stampCopy } from "./apply.ts"

const offerCard = fixtureCards(w516).find((c) => c.number === 15) as BoardCard

describe("stamp copy picks the board's shape", () => {
  it("tags an Offer card with the green Offer tag on the board (W5.16)", () => {
    const stamp = boardStamp(offerCard, BOARD_DAY)
    expect(stamp && stampCopy(stamp)).toEqual({ tone: "filled", label: "Offer" })
  })

  it("counts down to the reply date in an orange ring on the job page (W5.17)", () => {
    const stamp = detailStamp(offerCard, BOARD_DAY)
    expect(stamp && stampCopy(stamp)).toEqual({
      tone: "urgent",
      label: "Reply in",
      value: 7,
      unit: "days",
    })
  })

  it("outlines Closed as a grey tag (W5.13)", () => {
    expect(stampCopy({ kind: "closed_badge" })).toEqual({ tone: "outlined", label: "Closed" })
  })
})
