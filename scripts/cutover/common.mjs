// What every cutover script shares: how an email becomes a person, and how a database URL
// becomes a pg connection that never sends people's data in plaintext over a network.
import { readFileSync } from "node:fs"

/**
 * The key one person is found by. Matches the app's log-in, which trims and lowercases the
 * whole address (src/server/auth.ts), after NFC so two Unicode forms of one address are one
 * person. count.mjs and import-v1.mjs both use it, so their people counts agree.
 */
export const emailKey = (email) => String(email).normalize("NFC").trim().toLowerCase()

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])
const TLS_MODES = new Set(["require", "verify-ca", "verify-full"])
const SSL_PARAMS = ["sslmode", "ssl", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]

/** The host pg connects to: `?host=` wins over the URL's host, as in pg-connection-string. */
export function effectiveHost(url) {
  const parsed = new URL(url)
  return decodeURIComponent(parsed.searchParams.get("host") ?? parsed.hostname)
}

/** This machine, a Unix socket, or a Docker service name (one label, no dots). */
export function isLocalHost(host) {
  if (host === "" || host.startsWith("/") || LOOPBACK.has(host)) return true
  return /^[a-z0-9][a-z0-9_-]*$/iu.test(host) && !/^\d+$/u.test(host)
}

/**
 * pg options for a URL. A remote host must ask for TLS with `sslmode=require`, `verify-ca` or
 * `verify-full`, or this throws before any connection. The modes mean what they mean in libpq
 * (so the same URL works in psql): `require` encrypts without checking the certificate, which
 * is what Railway's self-signed Postgres certificate allows; `verify-full` checks it against
 * `sslrootcert` or the system CAs. pg itself reads `sslmode=require` as verify-full, so the
 * TLS parameters are taken off the URL and passed as `ssl` instead.
 */
export function connectionConfig(url, applicationName) {
  const host = effectiveHost(url)
  if (isLocalHost(host)) return { connectionString: url, application_name: applicationName }

  const parsed = new URL(url)
  const mode = parsed.searchParams.get("sslmode")
  if (!TLS_MODES.has(mode ?? ""))
    throw new Error(
      `refusing to connect to ${host} without TLS (sslmode=${mode ?? "unset"}). ` +
        "Add ?sslmode=require, or sslmode=verify-full&sslrootcert=<CA file>, to the URL. " +
        "Only localhost, 127.0.0.1, ::1 and Docker service names may connect without TLS.",
    )
  const rootCert = parsed.searchParams.get("sslrootcert")
  for (const name of SSL_PARAMS) parsed.searchParams.delete(name)
  const ca = rootCert ? readFileSync(rootCert, "utf8") : undefined
  const ssl =
    mode === "verify-full"
      ? { rejectUnauthorized: true, ca }
      : mode === "verify-ca" || ca
        ? { rejectUnauthorized: true, ca, checkServerIdentity: () => undefined }
        : { rejectUnauthorized: false }
  return { connectionString: parsed.toString(), application_name: applicationName, ssl }
}
