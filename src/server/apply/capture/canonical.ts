/**
 * The duplicate key of a job link. It runs before any fetch, so W5.10 can answer from the
 * board alone. A site with a known job-id pattern keys on that id; any other link keys on
 * its normalized URL.
 */

/** Sites gate G4 measured. Only CareerViet answered a server fetch (11/11). */
export const SITES = {
  careerviet: { hosts: ["careerviet.vn"], fetch: true },
  topcv: { hosts: ["topcv.vn"], fetch: false },
  itviec: { hosts: ["itviec.com"], fetch: false },
  vietnamworks: { hosts: ["vietnamworks.com"], fetch: false },
  linkedin: { hosts: ["linkedin.com"], fetch: false },
  facebook: { hosts: ["facebook.com", "fb.com"], fetch: false },
} as const

export type Site = keyof typeof SITES

export type JobLink = {
  /** The link as it will be fetched and stored. */
  readonly url: string
  readonly host: string
  readonly site: Site | null
  readonly key: string
}

const TRACKING = new Set(["fbclid", "gclid", "trk", "trackingid", "refid", "ref"])

const MOBILE_PREFIXES = ["www.", "m.", "mobile.", "mbasic.", "touch."]

/** The job id inside a known site's path, or null when the path is not a job page. */
const JOB_ID: Record<Site, (url: URL) => string | null> = {
  careerviet: (url) => url.pathname.match(/\.([0-9A-F]{8})\.html$/i)?.[1]?.toUpperCase() ?? null,
  topcv: (url) => url.pathname.match(/(?:\/|-j)(\d+)\.html$/)?.[1] ?? null,
  itviec: (url) => url.pathname.match(/^\/it-jobs\/([a-z0-9-]+-[0-9a-z]{4})\/?$/)?.[1] ?? null,
  vietnamworks: (url) => url.pathname.match(/-(\d+)-j[vd]\/?$/)?.[1] ?? null,
  linkedin: (url) =>
    url.pathname.match(/^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1] ??
    url.searchParams.get("currentJobId")?.match(/^\d+$/)?.[0] ??
    null,
  facebook: (url) => {
    const m = url.pathname.match(/^\/groups\/([^/]+)\/(?:posts|permalink)\/(\d+)\/?$/)
    return m ? `${m[1]}/${m[2]}` : null
  },
}

/** Lowercase, without `www.` or a mobile prefix, and without LinkedIn's country subdomain. */
export function normalizeHost(hostname: string): string {
  let host = hostname.toLowerCase().replace(/\.$/, "")
  for (const prefix of MOBILE_PREFIXES) {
    if (host.startsWith(prefix)) host = host.slice(prefix.length)
  }
  return host.replace(/^[a-z]{2}\.linkedin\.com$/, "linkedin.com")
}

export function siteOf(host: string): Site | null {
  for (const [site, spec] of Object.entries(SITES) as [Site, (typeof SITES)[Site]][]) {
    if (spec.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return site
  }
  return null
}

/** Accepts what people paste: a full link, or one without its scheme such as `lumiere.vn/careers/x`. */
export function parseJobLink(raw: string): JobLink | null {
  const text = raw.trim()
  if (!text || /\s/.test(text)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (!url.hostname.includes(".") && !url.hostname.startsWith("[")) return null
  if (url.username || url.password) return null

  url.hash = ""
  for (const name of [...url.searchParams.keys()]) {
    const lower = name.toLowerCase()
    if (lower.startsWith("utm_") || TRACKING.has(lower)) url.searchParams.delete(name)
  }
  const host = normalizeHost(url.hostname)
  const site = siteOf(host)
  const id = site ? JOB_ID[site](url) : null
  url.searchParams.sort()
  const path = url.pathname.replace(/\/+$/, "") || "/"
  const query = url.searchParams.toString()
  const key = id
    ? `${site}:${id}`
    : `${host}${url.port ? `:${url.port}` : ""}${path}${query ? `?${query}` : ""}`
  return { url: url.href, host, site, key }
}

/** The stored duplicate key for a job's link, or null when it has none. */
export function canonicalKeyOf(url: string | null): string | null {
  return url ? (parseJobLink(url)?.key ?? null) : null
}
