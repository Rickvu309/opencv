import { describe, expect, it } from "vitest"
import { type Instant, type Week, Zone, compareInstants, weekOf } from "../time.ts"
import { type LimitAnchor, limitWeek, weeklyUsage } from "./limit.ts"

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

  it("keeps the week's zone after a zone change until that week ends", () => {
    const week = { start: at("2026-12-07T00:00:00.000Z"), end: at("2026-12-14T00:00:00.000Z") }
    const anchor = { ...week, zone: hcm }
    expect(limitWeek(at("2026-12-10T12:00:00.000Z"), london, anchor)).toEqual(week)
    // London's Monday 07:00 comes seven hours after HCM's, so the first London week runs from
    // HCM's boundary to London's Monday 07:00 a week later: seven days and seven hours.
    const first = { start: at("2026-12-14T00:00:00.000Z"), end: at("2026-12-21T07:00:00.000Z") }
    expect(limitWeek(at("2026-12-14T03:00:00.000Z"), london, anchor)).toEqual(first)
    expect(limitWeek(at("2026-12-14T08:00:00.000Z"), london, anchor)).toEqual(first)
    expect(limitWeek(at("2026-12-21T07:00:00.000Z"), london, { ...first, zone: london })).toEqual({
      start: "2026-12-21T07:00:00.000Z",
      end: "2026-12-28T07:00:00.000Z",
    })
  })

  it("gives no fresh week fifteen hours after the last when a person moves west", () => {
    // HCM at the limit moves to Los Angeles on Sunday. LA's Monday 07:00 is 15:00 UTC, fifteen
    // hours after HCM's, so a fresh week there would start the same day.
    const la = Zone.parse("America/Los_Angeles")
    const anchor = {
      start: at("2026-11-30T00:00:00.000Z"),
      end: at("2026-12-07T00:00:00.000Z"),
      zone: hcm,
    }
    const first = { start: "2026-12-07T00:00:00.000Z", end: "2026-12-14T15:00:00.000Z" }
    expect(limitWeek(at("2026-12-07T00:00:00.000Z"), la, anchor)).toEqual(first)
    expect(limitWeek(at("2026-12-07T15:01:00.000Z"), la, anchor)).toEqual(first)
  })

  it("never starts a week early when the new zone's Monday 07:00 comes first", () => {
    // Kiritimati (UTC+14) reaches Monday 07:00 at Sunday 17:00 UTC, seven hours before HCM.
    // Its next Monday 07:00 would close a week of six days and seventeen hours, so the first
    // Kiritimati week runs to the one after.
    const kiritimati = Zone.parse("Pacific/Kiritimati")
    const week = { start: at("2026-11-30T00:00:00.000Z"), end: at("2026-12-07T00:00:00.000Z") }
    const anchor = { ...week, zone: hcm }
    expect(limitWeek(at("2026-12-06T18:00:00.000Z"), kiritimati, anchor)).toEqual(week)
    expect(limitWeek(at("2026-12-07T00:00:00.000Z"), kiritimati, anchor)).toEqual({
      start: "2026-12-07T00:00:00.000Z",
      end: "2026-12-20T17:00:00.000Z",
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

  it("never makes a week shorter than seven days, whatever zone a person moves to and when", () => {
    const zones = [
      "Etc/GMT+12",
      "Pacific/Pago_Pago",
      "Pacific/Honolulu",
      "America/Los_Angeles",
      "America/New_York",
      "America/St_Johns",
      "America/Sao_Paulo",
      "UTC",
      "Europe/London",
      "Europe/Lisbon",
      "Europe/Berlin",
      "Asia/Tehran",
      "Asia/Kathmandu",
      "Asia/Ho_Chi_Minh",
      "Australia/Lord_Howe",
      "Australia/Sydney",
      "Pacific/Chatham",
      "Pacific/Auckland",
      "Pacific/Tongatapu",
      "Pacific/Kiritimati",
    ].map((z) => Zone.parse(z))
    const random = seeded(20261204)
    const HOUR = 3_600_000
    const DAY = 24 * HOUR
    // 2026-01-01 to 2027-12-31, so changes land on both sides of every DST switch.
    const from = Date.parse("2026-01-01T00:00:00.000Z")
    const span = 2 * 365 * DAY
    let transitions = 0

    for (const before of zones) {
      for (const after of zones) {
        if (before === after) continue
        for (let round = 0; round < 3; round++) {
          const firstCall = from + Math.floor(random() * span)
          const change = firstCall + Math.floor(random() * 14 * DAY)
          const ctx = `${before} -> ${after}, first call ${iso(firstCall)}, change ${iso(change)}`
          const stored: { anchor: LimitAnchor | null } = { anchor: null }
          const weeks: LimitAnchor[] = []
          // What `anchorLimitWeek` does: store the week counted now, in the zone the person has now.
          const touch = (ms: number, zone: Zone) => {
            const now = iso(ms)
            const week = limitWeek(now, zone, stored.anchor)
            expect(contains(week, now), ctx).toBe(true)
            if (stored.anchor?.start === week.start && stored.anchor.end === week.end) return
            stored.anchor = { ...week, zone }
            weeks.push(stored.anchor)
          }
          if (random() < 0.7) touch(firstCall, before)
          touch(change, before)
          let ms = change
          while (ms < change + 40 * DAY) {
            const end = stored.anchor ? Date.parse(stored.anchor.end) : ms
            ms = random() < 0.5 && end > ms ? end : ms + 1 + Math.floor(random() * 30 * HOUR)
            touch(ms, after)
          }

          for (const [i, week] of weeks.entries()) {
            const prev = weeks[i - 1]
            if (!prev) continue
            // The time from one fresh limit to the next is the length of the week between them.
            const length = Date.parse(week.end) - Date.parse(week.start)
            expect(compareInstants(week.start, prev.end), ctx).toBeGreaterThanOrEqual(0)
            expect(isMonday0700(week.end, week.zone), ctx).toBe(true)
            if (prev.zone !== week.zone && week.start === prev.end) {
              transitions++
              // 7 days plus how far the new zone's Monday 07:00 falls after the old one's.
              const shift = mod(offset(prev.end, prev.zone) - offset(week.end, week.zone), 7 * DAY)
              expect(length, ctx).toBeGreaterThanOrEqual(7 * DAY)
              expect(length, ctx).toBe(7 * DAY + shift)
            } else {
              // A week in one zone is seven local days; only that zone's own DST switch moves it.
              expect(week, ctx).toMatchObject(weekOf(week.start, week.zone))
              expect(Math.abs(length - 7 * DAY), ctx).toBeLessThanOrEqual(HOUR)
            }
          }
        }
      }
    }
    expect(transitions).toBeGreaterThan(500)
  })
})

function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

const iso = (ms: number) => new Date(ms).toISOString() as Instant

const mod = (n: number, m: number) => ((n % m) + m) % m

function contains(week: Week, now: Instant) {
  return compareInstants(week.start, now) <= 0 && compareInstants(now, week.end) < 0
}

function wall(instant: Instant, zone: Zone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  )
  return parts as Record<string, string>
}

/** The zone's UTC offset at `instant`, in milliseconds. */
function offset(instant: Instant, zone: Zone) {
  const p = wall(instant, zone)
  const [y, mo, d, h, mi, se] = [p.year, p.month, p.day, p.hour, p.minute, p.second].map(Number)
  const local = Date.UTC(y ?? 0, (mo ?? 1) - 1, d, h, mi, se)
  return local - Date.parse(instant)
}

function isMonday0700(instant: Instant, zone: Zone) {
  const p = wall(instant, zone)
  return p.weekday === "Mon" && Number(p.hour) === 7 && Number(p.minute) === 0
}
