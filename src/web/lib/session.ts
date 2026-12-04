import { useSyncExternalStore } from "react"

export type Me = {
  id: string
  email: string
  name: string
  needsName: boolean
  setUp: boolean
  startPath: string
  google: boolean
}

export type GoogleProvider = "google" | "mock-google" | null

let expired = false
const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}

/** Any 401 from the API opens W6.6 over the current screen. */
export function reportUnauthorized() {
  if (expired) return
  expired = true
  emit()
}

export function clearExpired() {
  if (!expired) return
  expired = false
  emit()
}

export function useSessionExpired(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => expired,
  )
}

/** Fetch for app screens: a 401 reports the expired session. */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(path, init)
  if (res.status === 401) reportUnauthorized()
  return res
}

export const postJson = (path: string, body: unknown, init?: RequestInit) =>
  fetch(path, {
    ...init,
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

let known: Me | null = null

const personListeners = new Set<() => void>()

/** Runs whenever the tab's person changes, so a per-person cache can drop the last person's data. */
export function onPersonChange(listener: () => void): () => void {
  personListeners.add(listener)
  return () => personListeners.delete(listener)
}

const LAST_APP_PATH = "opencv.lastAppPath"

/** Drops everything this tab holds for the last person, before the next one renders. */
function forgetPerson() {
  known = null
  try {
    sessionStorage.removeItem(LAST_APP_PATH)
  } catch {}
  for (const listener of personListeners) listener()
}

/** A code was accepted: the session is new and may belong to someone else. */
export function startSession() {
  forgetPerson()
  clearExpired()
}

/** The person behind the session cookie, or null. Never reports a 401. */
export async function fetchMe(): Promise<Me | null> {
  const res = await fetch("/api/me")
  if (res.status === 401) {
    known = null
    return null
  }
  if (!res.ok) throw new Error(`/api/me ${res.status}`)
  const me = (await res.json()) as Me
  if (known && known.id !== me.id) forgetPerson()
  known = me
  rememberLogin(me.email, me.google)
  return me
}

export type PersonCheck = "same" | "changed" | "out" | "unknown"

/**
 * Asks the server who the session cookie belongs to now. Another tab can log in as someone
 * else, so a tab that comes back confirms its person before it shows or refetches anything.
 * On a change `fetchMe` has already dropped the last person's caches.
 */
export async function confirmPerson(): Promise<PersonCheck> {
  const before = known?.id
  const me = await fetchMe().catch(() => undefined)
  if (me === undefined) return "unknown"
  if (me === null) {
    reportUnauthorized()
    return "out"
  }
  return before !== undefined && before !== me.id ? "changed" : "same"
}

/** Query keys for one person's data, so one person's cache entry never answers for another. */
export const personKey = (personId: string, ...parts: readonly string[]) =>
  ["person", personId, ...parts] as const

export class PersonChanged extends Error {}

/** `apiFetch` for a per-person query. An answer that arrives after the tab's person changed is dropped. */
export async function personFetch(personId: string, path: string): Promise<Response> {
  if (known && known.id !== personId) throw new PersonChanged()
  const res = await apiFetch(path)
  if (known && known.id !== personId) throw new PersonChanged()
  return res
}

/** The app shell's person, fetched once. Every fetchMe refreshes it and logging out clears it. */
export async function knownMe(): Promise<Me | null> {
  return known ?? fetchMe()
}

let provider: Promise<GoogleProvider> | null = null
export function googleProvider(): Promise<GoogleProvider> {
  provider ??= fetch("/api/login/options")
    .then((res) => res.json() as Promise<{ google: GoogleProvider }>)
    .then((body) => body.google)
    .catch(() => null)
  return provider
}

/** Sends the browser to Google, or to the preview's mock provider, and back to `next`. */
export async function startGoogle(next: string | null, loginHint?: string) {
  const which = await googleProvider()
  if (!which) return
  const callbackURL = next ? `/welcome?next=${encodeURIComponent(next)}` : "/welcome"
  const res = await postJson("/api/auth/sign-in/social", {
    provider: which,
    callbackURL,
    errorCallbackURL: "/login?error=google",
    loginHint,
  })
  const body = (await res.json()) as { url?: string }
  if (body.url) window.location.assign(body.url)
}

export const LAST_LOGIN = "opencv.lastLogin"

export type LastLogin = { email: string; google: boolean }

export function rememberLogin(email: string, google: boolean) {
  try {
    localStorage.setItem(LAST_LOGIN, JSON.stringify({ email, google }))
  } catch {}
}

export function lastLogin(): LastLogin | null {
  try {
    const raw = localStorage.getItem(LAST_LOGIN)
    return raw ? (JSON.parse(raw) as LastLogin) : null
  } catch {
    return null
  }
}

export function forgetLogin() {
  forgetPerson()
  try {
    localStorage.removeItem(LAST_LOGIN)
  } catch {}
}

/** Where "Back to app" returns: the last route outside Settings in this tab. */
export function rememberAppPath(href: string) {
  try {
    sessionStorage.setItem(LAST_APP_PATH, href)
  } catch {}
}

export function lastAppPath(): string | null {
  try {
    return sessionStorage.getItem(LAST_APP_PATH)
  } catch {
    return null
  }
}

export type SendResult =
  | { ok: true; waitMs: number }
  | { ok: false; code: "limit_reached"; waitMs: number }
  | { ok: false; code: "schema"; message: string }

export async function sendCode(email: string): Promise<SendResult> {
  const res = await postJson("/api/login/code", { email })
  const body = (await res.json()) as { waitMs?: number; code?: string; message?: string }
  if (res.ok) return { ok: true, waitMs: body.waitMs ?? 0 }
  if (res.status === 429) return { ok: false, code: "limit_reached", waitMs: body.waitMs ?? 0 }
  return { ok: false, code: "schema", message: body.message ?? "Enter an email address." }
}
