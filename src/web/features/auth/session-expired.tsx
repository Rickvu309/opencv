import { Trans } from "@lingui/react/macro"
import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import { useRouterState, useRouter } from "@tanstack/react-router"
import { Clock3 } from "lucide-react"
import { useEffect, useState } from "react"
import { useRefetchAll } from "../../lib/person-query.ts"
import { Button } from "../../ui/button.tsx"
import {
  type GoogleProvider,
  LAST_LOGIN,
  clearExpired,
  confirmPerson,
  forgetLogin,
  googleProvider,
  lastLogin,
  knownMe,
  postJson,
  onAccountDeleted,
  reportAccountDeleted,
  sendCode,
  startGoogle,
  useSessionEnd,
} from "../../lib/session.ts"
import { toast } from "../../ui/toast.tsx"
import { GoogleG } from "./layout.tsx"

const CHECK_MS = 30_000
const ACCOUNT_DELETED_COPY = "Your account is deleted. Log in to start a new one."
const isAuthPath = (path: string) => path.startsWith("/login") || path.startsWith("/welcome")

/**
 * Notices a session that ended or changed hands while the screen sat idle: on focus, when
 * another tab logs in, and every 30 seconds. Queries don't refetch on focus by themselves
 * (main.tsx), so nothing is fetched for the old person before the check answers. A new person
 * gets the shell again from their start page.
 */
function useSessionWatch(active: boolean) {
  const router = useRouter()
  const refetchAll = useRefetchAll()
  useEffect(() => {
    if (!active) return
    const check = async (refetch: boolean) => {
      const person = await confirmPerson()
      if (person === "changed") {
        const me = await knownMe()
        if (me) await router.navigate({ href: me.startPath, replace: true })
        await router.invalidate()
      } else if (person === "same" && refetch) {
        await refetchAll()
      }
    }
    const onFocus = () => void check(true)
    const onVisible = () => {
      if (document.visibilityState === "visible") void check(true)
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === LAST_LOGIN || event.key === null) void check(true)
    }
    const timer = setInterval(() => void check(false), CHECK_MS)
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("storage", onStorage)
    return () => {
      clearInterval(timer)
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("storage", onStorage)
    }
  }, [active, refetchAll, router])
}

/** W6.6, over whatever screen got the 401. */
export function SessionExpired() {
  const router = useRouter()
  const location = useRouterState({ select: (s) => s.location })
  const onAppScreen = !isAuthPath(location.pathname) && location.pathname !== "/"
  const end = useSessionEnd()
  const expired = end === "expired"
  // Google is offered only to a person whose account has a Google link (OC-04 F4).
  const [google, setGoogle] = useState<GoogleProvider>(null)
  const [busy, setBusy] = useState(false)
  useSessionWatch(onAppScreen && !end)

  useEffect(() => onAccountDeleted(reportAccountDeleted), [])

  // The account is gone, so nothing was saved: leave the shell, then drop the person's caches.
  useEffect(() => {
    if (end !== "deleted" || !onAppScreen) return
    void router.navigate({ to: "/login", replace: true }).then(() => {
      forgetLogin()
      toast(ACCOUNT_DELETED_COPY)
    })
  }, [end, onAppScreen, router])

  useEffect(() => {
    if (expired) void googleProvider().then(setGoogle)
  }, [expired])

  const open = expired && onAppScreen
  const last = open ? lastLogin() : null
  const here = location.href

  async function emailCode() {
    if (!last) {
      clearExpired()
      return router.navigate({ to: "/login", search: { next: here } })
    }
    setBusy(true)
    await sendCode(last.email).catch(() => null)
    setBusy(false)
    clearExpired()
    await router.navigate({ to: "/login/code", search: { email: last.email, next: here } })
  }

  async function logOut() {
    await postJson("/api/auth/sign-out", {}).catch(() => null)
    await router.navigate({ to: "/login" })
    forgetLogin()
    clearExpired()
  }

  return (
    <BaseDialog.Root open={open} disablePointerDismissal onOpenChange={() => undefined}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-scrim backdrop-blur-[6px] transition-opacity duration-150 ease-micro data-starting-style:opacity-0 motion-reduce:transition-none" />
        <BaseDialog.Popup className="fixed top-1/2 left-1/2 z-50 flex w-[380px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-14 bg-card p-6 text-center shadow-dialog outline-none transition-[opacity,scale] duration-150 ease-micro data-starting-style:scale-[0.97] data-starting-style:opacity-0 motion-reduce:transition-none">
          <span className="flex size-10 items-center justify-center rounded-full bg-chip text-ink-secondary">
            <Clock3 aria-hidden className="size-5" />
          </span>
          <BaseDialog.Title className="mt-4 text-[20px] font-semibold text-ink">
            <Trans>You've been logged out</Trans>
          </BaseDialog.Title>
          <BaseDialog.Description className="mt-1.5 text-14 text-ink-secondary">
            <Trans>Log in again. Your work is saved.</Trans>
          </BaseDialog.Description>
          {last?.google && google && (
            <Button
              variant="outline"
              size="lg"
              className="mt-5 w-full border-line"
              onClick={() => void startGoogle(here, last.email)}
            >
              <GoogleG />
              <span className="truncate">
                <Trans>Continue as {last.email}</Trans>
              </span>
            </Button>
          )}
          <Button
            variant="text"
            size="md"
            className="mt-3 font-medium text-ink"
            disabled={busy}
            onClick={() => void emailCode()}
          >
            <Trans>Email me a code</Trans>
          </Button>
          <Button
            variant="text"
            size="sm"
            className="mt-1 text-ink-muted"
            onClick={() => void logOut()}
          >
            <Trans>Log out</Trans>
          </Button>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
