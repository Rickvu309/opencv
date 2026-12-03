import { describe, expect, it } from "vitest"
import { type Instant, Zone } from "../time.ts"
import { limitWeek, weeklyUsage } from "./limit.ts"

const hcm = Zone.parse("Asia/Ho_Chi_Minh")
const london = Zone.parse("Europe/London")
const at = (iso: string) => iso as Instant

describe("the Weekly limit", () => {
  it("resets Monday 07:00 in Asia/Ho_Chi_Minh", () => {
    // Monday 7 December 2026, 06:59 and 07:00 in Ho Chi Minh City (UTC+7).
    const before = limitWeek(at("2026-12-06T23:59:00.000Z"), hcm, null)
    const after = limitWeek(at("2026-12-07T00:00:00.000Z"), hcm, null)
    expect(before).toEqual({
      start: "2026-11-30T00:00:00.000Z",
      end: "2026-12-07T00:00:00.000Z",
    })
    expect(after).toEqual({
      start: "2026-12-07T00:00:00.000Z",
      end: "2026-12-14T00:00:00.000Z",
    })
  })

  it("keeps the week's zone after a zone change until the next Monday", () => {
    const anchor = { start: at("2026-12-07T00:00:00.000Z"), end: at("2026-12-14T00:00:00.000Z") }
    expect(limitWeek(at("2026-12-10T12:00:00.000Z"), london, anchor)).toEqual(anchor)
    // Once that week ends, the new zone counts from that boundary: Monday 07:00 in London is
    // 07:00 UTC in winter, so the first London week is the seven hours left of it.
    expect(limitWeek(at("2026-12-14T03:00:00.000Z"), london, anchor)).toEqual({
      start: "2026-12-14T00:00:00.000Z",
      end: "2026-12-14T07:00:00.000Z",
    })
    expect(limitWeek(at("2026-12-14T08:00:00.000Z"), london, anchor)).toEqual({
      start: "2026-12-14T07:00:00.000Z",
      end: "2026-12-21T07:00:00.000Z",
    })
  })

  it("never starts a week early when the new zone's Monday 07:00 comes first", () => {
    // Kiritimati (UTC+14) reaches Monday 07:00 at Sunday 17:00 UTC, seven hours before HCM.
    const kiritimati = Zone.parse("Pacific/Kiritimati")
    const anchor = { start: at("2026-11-30T00:00:00.000Z"), end: at("2026-12-07T00:00:00.000Z") }
    expect(limitWeek(at("2026-12-06T18:00:00.000Z"), kiritimati, anchor)).toEqual(anchor)
    expect(limitWeek(at("2026-12-07T00:00:00.000Z"), kiritimati, anchor)).toEqual({
      start: "2026-12-07T00:00:00.000Z",
      end: "2026-12-13T17:00:00.000Z",
    })
    expect(limitWeek(at("2026-12-06T18:00:00.000Z"), kiritimati, null).start).toBe(
      "2026-12-06T17:00:00.000Z",
    )
  })

  it("turns micro-dollars into a whole percent of the plan's limit", () => {
    const week = { start: at("2026-12-07T00:00:00.000Z"), end: at("2026-12-14T00:00:00.000Z") }
    expect(weeklyUsage("free", 190_000, week)).toMatchObject({
      percent: 38,
      reached: false,
      resetsAt: "2026-12-14T00:00:00.000Z",
    })
    expect(weeklyUsage("free", 499_999, week)).toMatchObject({ percent: 99, reached: false })
    expect(weeklyUsage("free", 500_000, week)).toMatchObject({ percent: 100, reached: true })
    expect(weeklyUsage("pro", 500_000, week)).toMatchObject({ percent: 33, reached: false })
    expect(weeklyUsage("free", 0, week).percent).toBe(0)
  })
})
