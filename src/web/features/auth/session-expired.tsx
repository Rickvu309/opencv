import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import { useRouterState, useRouter } from "@tanstack/react-router"
import { Clock3 } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "../../ui/button.tsx"
import {
  type GoogleProvider,
  clearExpired,
  forgetLogin,
  googleProvider,
  lastLogin,
  postJson,
  reportUnauthorized,
  sendCode,
  startGoogle,
  useSessionExpired,
} from "../../lib/session.ts"
import { GoogleG } from "./layout.tsx"

const CHECK_MS = 30_000
const isAuthPath = (path: string) => path.startsWith("/login") || path.startsWith("/welcome")

/** Notices a session that ended while the screen sat idle: on focus and every 30 seconds. */
function useSessionWatch(active: boolean) {
  useEffect(() => {
    if (!active) return
    const check = () => {
      void fetch("/api/me").then((res) => {
        if (res.status === 401) reportUnauthorized()
      })
    }
    const timer = setInterval(check, CHECK_MS)
    window.addEventListener("focus", check)
    return () => {
      clearInterval(timer)
      window.removeEventListener("focus", check)
    }
  }, [active])
}

/** W6.6, over whatever screen got the 401. */
export function SessionExpired() {
  const router = useRouter()
  const location = useRouterState({ select: (s) => s.location })
  const onAppScreen = !isAuthPath(location.pathname) && location.pathname !== "/"
  const expired = useSessionExpired()
  const [google, setGoogle] = useState<GoogleProvider>(null)
  const [busy, setBusy] = useState(false)
  useSessionWatch(onAppScreen && !expired)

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
    forgetLogin()
    clearExpired()
    await router.navigate({ to: "/login" })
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
            You've been logged out
          </BaseDialog.Title>
          <BaseDialog.Description className="mt-1.5 text-14 text-ink-secondary">
            Log in again. Your work is saved.
          </BaseDialog.Description>
          {last && google && (
            <Button
              variant="outline"
              size="lg"
              className="mt-5 w-full border-line"
              onClick={() => void startGoogle(here, last.email)}
            >
              <GoogleG />
              <span className="truncate">Continue as {last.email}</span>
            </Button>
          )}
          <Button
            variant="text"
            size="md"
            className="mt-3 font-medium text-ink"
            disabled={busy}
            onClick={() => void emailCode()}
          >
            Email me a code
          </Button>
          <Button
            variant="text"
            size="sm"
            className="mt-1 text-ink-muted"
            onClick={() => void logOut()}
          >
            Log out
          </Button>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
