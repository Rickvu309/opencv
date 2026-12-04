import { lookup as dnsLookup } from "node:dns"
import http from "node:http"
import https from "node:https"
import { BlockList, type LookupFunction, isIP } from "node:net"

/** The old app's SSRF limits, which held. */
export const FETCH_LIMITS = {
  timeoutMs: 8_000,
  maxBytes: 512 * 1024,
  maxRedirects: 4,
} as const

const USER_AGENT = "opencv/1.0 (+https://opencv.me; job capture for one person)"

export type FetchFailure =
  /** The host or a redirect resolves to an address no outside fetch may reach. */
  | "blocked_address"
  /** A challenge, a login wall or a refusal such as 401, 403, 429 or 999. */
  | "blocked"
  | "timeout"
  | "too_many_redirects"
  | "not_html"
  | "unreadable"

export type Fetched =
  | {
      readonly ok: true
      readonly html: string
      readonly finalUrl: string
      /** The page was longer than the cap and was cut. JSON-LD sits near the top, so it is still read. */
      readonly truncated: boolean
    }
  | { readonly ok: false; readonly reason: FetchFailure; readonly status?: number }

export type FetchOptions = {
  /** Tests open loopback servers through this; production keeps the default. */
  readonly allowAddress?: (address: string) => boolean
  readonly timeoutMs?: number
  readonly maxBytes?: number
  readonly maxRedirects?: number
}

const PRIVATE = new BlockList()
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  PRIVATE.addSubnet(net, prefix, "ipv4")
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  PRIVATE.addSubnet(net, prefix, "ipv6")
}

/**
 * True for an address on the open internet. IPv4-mapped IPv6, NAT64 and 6to4 are refused
 * whole, so no embedded private IPv4 address slips through.
 */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 0) return false
  // BlockList also matches IPv4 against IPv6 rules through the mapped form, so the mapped
  // range is refused here rather than as a subnet.
  if (family === 6 && /^(0{0,4}:){0,5}:?ffff:/i.test(address)) return false
  return !PRIVATE.check(address, family === 4 ? "ipv4" : "ipv6")
}

class Refused extends Error {
  readonly reason: FetchFailure
  constructor(reason: FetchFailure) {
    super(reason)
    this.reason = reason
  }
}

/** Resolves the name and refuses it unless every address is allowed, so the socket connects only to a checked IP. */
function guardedLookup(allow: (address: string) => boolean): LookupFunction {
  return (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0)
      const list = addresses as unknown as { address: string; family: number }[]
      if (list.length === 0 || !list.every((a) => allow(a.address))) {
        return callback(new Refused("blocked_address"), "", 0)
      }
      if (options.all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list)
      const first = list[0] as { address: string; family: number }
      return callback(null, first.address, first.family)
    })
  }
}

type Hop =
  | { readonly kind: "redirect"; readonly location: string }
  | {
      readonly kind: "page"
      readonly status: number
      readonly type: string
      readonly body: Buffer
      readonly truncated: boolean
    }

function request(
  url: URL,
  allow: (address: string) => boolean,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http
    const req = client.request(
      url,
      {
        method: "GET",
        signal,
        lookup: guardedLookup(allow),
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "vi-VN,vi;q=0.9,en;q=0.8",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0
        const location = res.headers.location
        if (status >= 300 && status < 400 && location) {
          res.resume()
          return resolve({ kind: "redirect", location })
        }
        const chunks: Buffer[] = []
        let size = 0
        let done = false
        const finish = (truncated: boolean) => {
          if (done) return
          done = true
          resolve({
            kind: "page",
            status,
            type: String(res.headers["content-type"] ?? ""),
            body: Buffer.concat(chunks).subarray(0, maxBytes),
            truncated,
          })
        }
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk)
          size += chunk.length
          if (size > maxBytes) {
            finish(true)
            res.destroy()
          }
        })
        res.on("end", () => finish(false))
        res.on("error", (error) => (done ? undefined : reject(error)))
      },
    )
    req.on("error", reject)
    req.end()
  })
}

const CHALLENGE = /Just a moment|cf-chl|challenge-platform|cf_chl_opt|Attention Required/i

/**
 * One GET for one person's action, under the SSRF limits: every hop's address is checked,
 * redirects are followed by hand and re-checked, the whole fetch shares one timeout, and the
 * body stops at the cap. A challenge is never solved; the person pastes the text instead.
 */
export async function guardedFetch(link: string, options: FetchOptions = {}): Promise<Fetched> {
  const allow = options.allowAddress ?? isPublicAddress
  const maxBytes = options.maxBytes ?? FETCH_LIMITS.maxBytes
  const maxRedirects = options.maxRedirects ?? FETCH_LIMITS.maxRedirects
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? FETCH_LIMITS.timeoutMs)
  try {
    let url = new URL(link)
    for (let hop = 0; hop <= maxRedirects; hop++) {
      if (url.protocol !== "http:" && url.protocol !== "https:") return fail("blocked_address")
      const literal = url.hostname.replace(/^\[|\]$/g, "")
      if (isIP(literal) && !allow(literal)) return fail("blocked_address")
      const res = await request(url, allow, maxBytes, controller.signal)
      if (res.kind === "redirect") {
        url = new URL(res.location, url)
        continue
      }
      const html = res.body.toString("utf8")
      if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 999) {
        return fail("blocked", res.status)
      }
      if (CHALLENGE.test(html.slice(0, 20_000))) return fail("blocked", res.status)
      if (res.status !== 200) return fail("unreadable", res.status)
      if (!/^\s*(text\/html|application\/xhtml\+xml)/i.test(res.type)) return fail("not_html")
      return { ok: true, html, finalUrl: url.href, truncated: res.truncated }
    }
    return fail("too_many_redirects")
  } catch (error) {
    if (error instanceof Refused) return fail(error.reason)
    if (controller.signal.aborted) return fail("timeout")
    return fail("unreadable")
  } finally {
    clearTimeout(timer)
  }
}

const fail = (reason: FetchFailure, status?: number): Fetched => ({ ok: false, reason, status })
