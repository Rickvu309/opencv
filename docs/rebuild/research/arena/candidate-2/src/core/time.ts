/**
 * The only module that turns a LocalDate into a Date, or a Date into a LocalDate.
 * Deadlines, stamps, the quiet sweep and the quota week all go through here.
 */
import { z } from "zod";

export const LocalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).brand<"LocalDate">();
export type LocalDate = z.infer<typeof LocalDate>;
export const Instant = z.iso.datetime().brand<"Instant">();
export type Instant = z.infer<typeof Instant>;
export const Zone = z.string().min(1).brand<"Zone">(); // IANA, validated against Intl at the settings boundary
export type Zone = z.infer<typeof Zone>;

export const DEFAULT_ZONE = "Asia/Ho_Chi_Minh" as Zone;

/** Injected everywhere; no domain function calls Date.now(). */
export interface Clock {
  now(): Instant;
}

export function todayIn(_zone: Zone, _now: Instant): LocalDate {
  // TODO: Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(now)) -> YYYY-MM-DD
  throw new Error("not implemented");
}

/** b - a in whole calendar days. Negative when b is before a. Pure date arithmetic on the YYYY-MM-DD triple, no zone. */
export function daysBetween(_a: LocalDate, _b: LocalDate): number {
  // TODO: Date.UTC(y, m-1, d) on both, divide by 86_400_000. Never touches a zone, so DST cannot leak in.
  throw new Error("not implemented");
}

export function addDays(_d: LocalDate, _n: number): LocalDate {
  throw new Error("not implemented");
}

/** Calendar date of an instant as the person sees it. */
export function localDateOf(_at: Instant, _zone: Zone): LocalDate {
  throw new Error("not implemented");
}

/**
 * Start of the quota week containing `now`: the most recent Monday 07:00 in `zone`.
 * Invariant: the window is derived from (now, zone) at READ time and ledger rows keep their instant,
 * so changing zone mid-week re-slices history instead of rewriting it. See rationale D-29 (zone change).
 */
export function quotaWeek(_now: Instant, _zone: Zone): { readonly start: Instant; readonly resetsAt: Instant } {
  throw new Error("not implemented");
}

/** Interview times are typed as wall time in the user's zone and converted exactly once, here. */
export function instantFromWallTime(_date: LocalDate, _hhmm: string, _zone: Zone): Instant {
  throw new Error("not implemented");
}
