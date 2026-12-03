import { i18n } from "@lingui/core"

/** The `Intl` tag for the active catalog. */
export const intlTag = (): string => (i18n.locale === "vi" ? "vi-VN" : "en-US")
export const isVietnamese = (): boolean => i18n.locale === "vi"

type Parts = { readonly year: number; readonly month: number; readonly day: number }

// 2024-01-01 is a Monday, so weekday 1 to 7 maps onto January 1 to 7 of 2024.
const UTC_NOON = (month: number, day: number, year = 2024) => Date.UTC(year, month - 1, day, 12)

/** "Mon" or "Monday"; "T2" or "Thứ Hai". Weekday 1 is Monday. */
export function weekdayName(weekday: number, width: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat(intlTag(), { weekday: width, timeZone: "UTC" }).format(
    UTC_NOON(1, weekday),
  )
}

/** "Dec"; "thg 12". */
export function monthName(month: number): string {
  return new Intl.DateTimeFormat(intlTag(), { month: "short", timeZone: "UTC" }).format(
    UTC_NOON(month, 1),
  )
}

/** English "Dec 6" (with ", 2025" when asked); Vietnamese always "06/12/25". */
export function shortDate(d: Parts, withYear = false): string {
  if (isVietnamese()) {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      timeZone: "UTC",
    }).format(UTC_NOON(d.month, d.day, d.year))
  }
  const text = `${monthName(d.month)} ${d.day}`
  return withYear ? `${text}, ${d.year}` : text
}

/** "15.000.000 ₫" in Vietnamese, "₫15,000,000" in English. */
export function money(vnd: number): string {
  return new Intl.NumberFormat(intlTag(), {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(vnd)
}
