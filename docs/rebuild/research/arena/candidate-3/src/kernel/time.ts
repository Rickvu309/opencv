import type { Instant, LocalDate } from "./ids"

export type Zone = string & { readonly zone: true }

/** What every context gets instead of reaching for `new Date()`. Tests inject a fixed one. */
export interface Clock {
  readonly zone: Zone
  now(): Instant
  today(): LocalDate
}

export function todayIn(now: Instant, zone: Zone): LocalDate {
  throw new Error("not implemented")
}
export function daysBetween(from: LocalDate, to: LocalDate): number {
  throw new Error("not implemented") // pure calendar arithmetic, no Date in the caller
}
export function localDateOf(at: Instant, zone: Zone): LocalDate {
  throw new Error("not implemented")
}
/** The only LocalDate -> Instant conversion in the codebase. Start of that day in `zone`. */
export function startOfDay(date: LocalDate, zone: Zone): Instant {
  throw new Error("not implemented")
}
/** Monday 07:00 in `zone` at or before `at`. The Coach week is [weekStart, weekStart + 7d). */
export function weekStart(at: Instant, zone: Zone): Instant {
  throw new Error("not implemented")
}
export function addDays(date: LocalDate, days: number): LocalDate {
  throw new Error("not implemented")
}
