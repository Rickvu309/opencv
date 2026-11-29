import { z } from "zod";

/** "2026-12-05". A calendar date in the user's zone. Never converted to a Date outside this file. */
export const LocalDate = z.iso.date().brand<"LocalDate">();
export type LocalDate = z.infer<typeof LocalDate>;
/** ISO-8601 UTC instant. */
export const Instant = z.iso.datetime().brand<"Instant">();
export type Instant = z.infer<typeof Instant>;
/** IANA zone, validated against Intl at the boundary. Default Asia/Ho_Chi_Minh. */
export type Zone = string & z.$brand<"Zone">;
export const DEFAULT_ZONE = "Asia/Ho_Chi_Minh" as Zone;

/** Everything a pure rule needs to know about "now". Built once per request or job, never inside domain code. */
export type Clock = { readonly now: Instant; readonly zone: Zone; readonly today: LocalDate };

export function clockAt(now: Instant, zone: Zone): Clock {
  return { now, zone, today: localDateOf(now, zone) };
}

export function localDateOf(instant: Instant, zone: Zone): LocalDate {
  void instant;
  void zone;
  throw new Error("not implemented");
}

/** b minus a, in calendar days. Pure date arithmetic on the strings, no zone involved. */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  void a;
  void b;
  throw new Error("not implemented");
}

/** Vietnamese posts write DD/MM/YYYY. This is the only parser of user-typed dates; MM/DD is never tried. */
export function parseDayMonthYear(text: string): LocalDate | null {
  void text;
  throw new Error("not implemented");
}

/**
 * The quota week containing `now`: Monday 07:00 local to the next Monday 07:00.
 * `zone` must be the user's quota zone (see coach/quota.ts), not the current profile zone.
 */
export type Week = { readonly start: Instant; readonly end: Instant };
export function weekOf(now: Instant, zone: Zone): Week {
  // TODO: find local Monday on/before localDateOf(now); if now < Monday 07:00 local, step back 7 days.
  // DST-safe because Asia/Ho_Chi_Minh has none, but compute via Intl for any zone.
  void now;
  void zone;
  throw new Error("not implemented");
}

/** Local wall time in `zone` to an instant. Used for interview times entered by the person. */
export function instantAt(date: LocalDate, wallTime: `${number}:${number}`, zone: Zone): Instant {
  void date;
  void wallTime;
  void zone;
  throw new Error("not implemented");
}
