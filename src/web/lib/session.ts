import { i18n } from "@lingui/core"
import { t } from "@lingui/core/macro"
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

/** Why the tab's session ended: it timed out or was logged out, or the account was deleted. */
export type SessionEnd = "expired" | "deleted"

let ended: SessionEnd | null = null
let asking = false
const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}

/**
 * Set in this browser when its account is deleted. It is outside the `opencv.` keys the delete
 * sweeps, so a tab that missed the `storage` event still knows on its next 401.
 */
export const ACCOUNT_DELETED = "opencv-account-deleted"

function deletedHere(): boolean {
  try {
    return localStorage.getItem(ACCOUNT_DELETED) !== null
  } catch {
    return false
  }
}

/** Another device's tab has no mark here, so the server says whether its session's account is gone. */
async function endReason(): Promise<SessionEnd> {
  if (deletedHere()) return "deleted"
  const res = await fetch("/api/account/ended").catch(() => null)
  const body = (res?.ok ? await res.json().catch(() => null) : null) as { ended?: string } | null
  return body?.ended === "deleted" ? "deleted" : "expired"
}

function endSession(reason: SessionEnd) {
  if (ended === reason) return
  ended = reason
  emit()
}

/** Any 401 from the API ends the session on screen: W6.6, or the deleted notice. */
export function reportUnauthorized() {
  if (ended || asking) return
  asking = true
  void endReason().then((reason) => {
    asking = false
    if (!ended) endSession(reason)
  })
}

export function clearExpired() {
  if (!ended) return
  ended = null
  emit()
}

export function useSessionEnd(): SessionEnd | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => ended,
  )
}

/**
 * The deleting tab marks this browser, so every other tab knows why its session ended: at once
 * through the `storage` event, or on its next 401 if it missed the event.
 */
export function markAccountDeleted() {
  try {
    localStorage.setItem(ACCOUNT_DELETED, String(Date.now()))
  } catch {}
  endSession("deleted")
}

/** Runs when another tab of this browser deletes the account. */
export function onAccountDeleted(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === ACCOUNT_DELETED && event.newValue !== null) listener()
  }
  window.addEventListener("storage", onStorage)
  return () => window.removeEventListener("storage", onStorage)
}

export function reportAccountDeleted() {
  endSession("deleted")
}

function clearDeletedMark() {
  try {
    localStorage.removeItem(ACCOUNT_DELETED)
  } catch {}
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
/** The last path on each phone tab (shell/tabs.ts). It belongs to the person, like the last app path. */
export const TAB_MEMORY = "opencv.tabs"

/** Drops everything this tab holds for the last person, before the next one renders. */
function forgetPerson() {
  known = null
  try {
    sessionStorage.removeItem(LAST_APP_PATH)
    sessionStorage.removeItem(TAB_MEMORY)
  } catch {}
  for (const listener of personListeners) listener()
}

/** A code was accepted: the session is new and may belong to someone else. */
export function startSession() {
  forgetPerson()
  clearDeletedMark()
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
  clearDeletedMark()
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

export class PersonChanged extends Error {}

/** `apiFetch` for a per-person query. An answer that arrives after the tab's person changed is dropped. */
export async function personFetch(
  personId: string,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  if (known && known.id !== personId) throw new PersonChanged()
  const res = await apiFetch(path, init)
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

/**
 * Sends the browser to Google, or to the preview's mock provider, and back to `next`.
 * False when this server has no Google client.
 */
export async function startGoogle(next: string | null, loginHint?: string): Promise<boolean> {
  const which = await googleProvider()
  if (!which) return false
  const callbackURL = next ? `/welcome?next=${encodeURIComponent(next)}` : "/welcome"
  const res = await postJson("/api/auth/sign-in/social", {
    provider: which,
    callbackURL,
    errorCallbackURL: "/login?error=google",
    loginHint,
  })
  const body = (await res.json()) as { url?: string }
  if (body.url) window.location.assign(body.url)
  return true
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
  const res = await postJson("/api/login/code", { email, locale: i18n.locale })
  const body = (await res.json()) as { waitMs?: number; code?: string; message?: string }
  if (res.ok) return { ok: true, waitMs: body.waitMs ?? 0 }
  if (res.status === 429) return { ok: false, code: "limit_reached", waitMs: body.waitMs ?? 0 }
  return { ok: false, code: "schema", message: t`Enter an email address like name@example.com.` }
}
