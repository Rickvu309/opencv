import { describe, expect, it } from "vitest"
import {
  DEFAULT_ZONE,
  Instant,
  LocalDate,
  addDays,
  daysBetween,
  formatDayMonthYear,
  instantAt,
  localDateOf,
  parseDayMonthYear,
  weekOf,
} from "./time.ts"

const day = (s: string) => LocalDate.parse(s)
const at = (s: string) => Instant.parse(s)

describe("daysBetween", () => {
  it("counts calendar days across month and year ends", () => {
    expect(daysBetween(day("2026-01-31"), day("2026-02-01"))).toBe(1)
    expect(daysBetween(day("2026-02-28"), day("2026-03-01"))).toBe(1)
    expect(daysBetween(day("2028-02-28"), day("2028-03-01"))).toBe(2)
    expect(daysBetween(day("2026-11-30"), day("2026-12-31"))).toBe(31)
    expect(daysBetween(day("2026-12-31"), day("2027-01-01"))).toBe(1)
    expect(daysBetween(day("2026-12-01"), day("2026-11-30"))).toBe(-1)
  })

  it("follows the Ho Chi Minh City date, not the UTC date, at a month end", () => {
    const lastMinuteOfNovember = localDateOf(at("2026-11-30T16:59:00.000Z"), DEFAULT_ZONE)
    const firstMinuteOfDecember = localDateOf(at("2026-11-30T17:00:00.000Z"), DEFAULT_ZONE)
    expect(lastMinuteOfNovember).toBe("2026-11-30")
    expect(firstMinuteOfDecember).toBe("2026-12-01")
    expect(daysBetween(lastMinuteOfNovember, firstMinuteOfDecember)).toBe(1)
    expect(localDateOf(at("2026-12-31T17:30:00.000Z"), DEFAULT_ZONE)).toBe("2027-01-01")
  })

  it("adds days across a month end", () => {
    expect(addDays(day("2026-11-30"), 1)).toBe("2026-12-01")
    expect(addDays(day("2026-03-01"), -1)).toBe("2026-02-28")
  })
})

describe("weekOf", () => {
  it("starts the week on Monday at 07:00 in Ho Chi Minh City", () => {
    // Monday 2026-11-30 07:00 in UTC+7 is 00:00 UTC.
    expect(weekOf(at("2026-11-30T00:00:00.000Z"), DEFAULT_ZONE)).toEqual({
      start: "2026-11-30T00:00:00.000Z",
      end: "2026-12-07T00:00:00.000Z",
    })
  })

  it("keeps Monday before 07:00 in the previous week", () => {
    expect(weekOf(at("2026-11-29T23:59:59.000Z"), DEFAULT_ZONE)).toEqual({
      start: "2026-11-23T00:00:00.000Z",
      end: "2026-11-30T00:00:00.000Z",
    })
  })

  it("puts Sunday night in the week that started the Monday before", () => {
    expect(weekOf(at("2026-12-06T16:30:00.000Z"), DEFAULT_ZONE).start).toBe(
      "2026-11-30T00:00:00.000Z",
    )
  })

  it("crosses a month end", () => {
    expect(weekOf(at("2026-12-02T05:00:00.000Z"), DEFAULT_ZONE).start).toBe(
      "2026-11-30T00:00:00.000Z",
    )
  })
})

describe("instantAt", () => {
  it("turns a local wall time into an instant", () => {
    expect(instantAt(day("2026-12-05"), "09:30", DEFAULT_ZONE)).toBe("2026-12-05T02:30:00.000Z")
  })
})

describe("parseDayMonthYear", () => {
  it("reads DD/MM/YYYY as written in Vietnamese posts", () => {
    expect(parseDayMonthYear("05/12/2026")).toBe("2026-12-05")
    expect(parseDayMonthYear(" 5/1/2027 ")).toBe("2027-01-05")
    expect(parseDayMonthYear("29.02.2028")).toBe("2028-02-29")
  })

  it("refuses dates that do not exist and other orders", () => {
    for (const text of ["12/31/2026", "31/02/2026", "2026-12-05", "05/12/26", "", "soon"]) {
      expect(parseDayMonthYear(text), text).toBeNull()
    }
  })

  it("writes a date back the same way", () => {
    expect(formatDayMonthYear(day("2026-12-05"))).toBe("05/12/2026")
  })
})
