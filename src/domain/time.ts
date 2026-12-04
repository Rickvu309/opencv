import { z } from "zod"

/** A calendar date such as "2026-12-05", in the person's zone. */
export const LocalDate = z.iso.date().brand<"LocalDate">()
export type LocalDate = z.infer<typeof LocalDate>
/** An ISO-8601 UTC instant such as "2026-12-05T01:30:00.000Z". */
export const Instant = z.iso.datetime().brand<"Instant">()
export type Instant = z.infer<typeof Instant>
/** An IANA zone name that Intl accepts. */
export const Zone = z.string().refine(isZone, { message: "Unknown time zone" }).brand<"Zone">()
export type Zone = z.infer<typeof Zone>
export const DEFAULT_ZONE = "Asia/Ho_Chi_Minh" as Zone

/** Everything a pure rule needs to know about now. Built once per request or job. */
export type Clock = { readonly now: Instant; readonly zone: Zone; readonly today: LocalDate }

/** The quota week: Monday 07:00 local to the next Monday 07:00. */
export type Week = { readonly start: Instant; readonly end: Instant }

const DAY_MS = 86_400_000

export function clockAt(now: Instant, zone: Zone): Clock {
  return { now, zone, today: localDateOf(now, zone) }
}

/** The one place the wall clock is read. */
export function systemClock(zone: Zone = DEFAULT_ZONE): Clock {
  return clockAt(instantFromMs(Date.now()), zone)
}

export function instantFromDate(date: Date): Instant {
  return date.toISOString() as Instant
}

export function dateFromInstant(instant: Instant): Date {
  return new Date(instant)
}

export function compareInstants(a: Instant, b: Instant): number {
  return Date.parse(a) - Date.parse(b)
}

export function localDateOf(instant: Instant, zone: Zone): LocalDate {
  const p = wallParts(Date.parse(instant), zone)
  return formatDate(p.year, p.month, p.day)
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const d = new Date(dateMs(date) + days * DAY_MS)
  return formatDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** `b` minus `a` in calendar days. */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  return Math.round((dateMs(b) - dateMs(a)) / DAY_MS)
}

/** 1 is Monday, 7 is Sunday. */
export function isoWeekday(date: LocalDate): number {
  const day = new Date(dateMs(date)).getUTCDay()
  return day === 0 ? 7 : day
}

/** A calendar date's parts, for formatting without building a Date. Month is 1 to 12. */
export function dateParts(date: LocalDate) {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number)
  return { year, month, day, weekday: isoWeekday(date) }
}

/** The wall clock in `zone` at `instant`, as "HH:MM". */
export function wallTimeOf(instant: Instant, zone: Zone): string {
  const p = wallParts(Date.parse(instant), zone)
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`
}

/** A wall time in `zone` as an instant. */
export function instantAt(date: LocalDate, wallTime: string, zone: Zone): Instant {
  const [hour = 0, minute = 0] = wallTime.split(":").map(Number)
  const wallMs = dateMs(date) + (hour * 60 + minute) * 60_000
  let utc = wallMs - offsetMs(wallMs, zone)
  utc = wallMs - offsetMs(utc, zone)
  return instantFromMs(utc)
}

export function weekOf(now: Instant, zone: Zone): Week {
  const today = localDateOf(now, zone)
  let monday = addDays(today, 1 - isoWeekday(today))
  if (compareInstants(now, instantAt(monday, "07:00", zone)) < 0) monday = addDays(monday, -7)
  return {
    start: instantAt(monday, "07:00", zone),
    end: instantAt(addDays(monday, 7), "07:00", zone),
  }
}

function isZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name })
    return true
  } catch {
    return false
  }
}

function instantFromMs(ms: number): Instant {
  return new Date(ms).toISOString() as Instant
}

function dateMs(date: LocalDate): number {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number)
  return Date.UTC(y, m - 1, d)
}

function formatDate(year: number, month: number, day: number): LocalDate {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` as LocalDate
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function wallParts(ms: number, zone: Zone) {
  let format = formatters.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
    formatters.set(zone, format)
  }
  const parts = format.formatToParts(ms)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0)
  return {
    year: part("year"),
    month: part("month"),
    day: part("day"),
    hour: part("hour"),
    minute: part("minute"),
    second: part("second"),
  }
}

/** How far the wall clock in `zone` runs ahead of UTC at instant `ms`. */
function offsetMs(ms: number, zone: Zone): number {
  const p = wallParts(ms, zone)
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return wall - Math.floor(ms / 1000) * 1000
}

/** A date as Vietnamese posts and the add form write it, DD/MM/YYYY. Never read as MM/DD. */
export function parseDayMonthYear(text: string): LocalDate | null {
  const m = text.trim().match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/)
  if (!m) return null
  const date = formatDate(Number(m[3]), Number(m[2]), Number(m[1]))
  const parsed = LocalDate.safeParse(date)
  return parsed.success && dateParts(parsed.data).day === Number(m[1]) ? parsed.data : null
}

export function formatDayMonthYear(date: LocalDate): string {
  const { year, month, day } = dateParts(date)
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`
}
