// The one date format on the site, as the blog index shows it: "Oct 7, 2026".
const siteDateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
})

/** Formats an ISO date (`2026-10-07`) the way every page on the site shows dates. */
export function formatSiteDate(isoDate: string): string {
  return siteDateFormat.format(new Date(`${isoDate}T00:00:00Z`))
}
