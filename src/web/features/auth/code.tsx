import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { OTPInput, REGEXP_ONLY_DIGITS, type SlotProps } from "input-otp"
import { CircleAlert, LoaderCircle, Mail } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { Button } from "../../ui/button.tsx"
import { cx } from "../../ui/cx.ts"
import { postJson, rememberLogin, sendCode, startSession } from "../../lib/session.ts"
import { AuthTitle, ErrorRow } from "./layout.tsx"

type Phase = "typing" | "verifying" | "wrong" | "other_browser" | "too_fast"

export type CodeProps = {
  email: string
  next?: string
  onChangeEmail: () => void
  onLoggedIn: (next: string) => void
}

const WEBMAIL: Record<string, string> = {
  "gmail.com": "https://mail.google.com/mail/u/0/#search/opencv",
  "googlemail.com": "https://mail.google.com/mail/u/0/#search/opencv",
  "outlook.com": "https://outlook.live.com/mail/",
  "hotmail.com": "https://outlook.live.com/mail/",
  "live.com": "https://outlook.live.com/mail/",
  "yahoo.com": "https://mail.yahoo.com/",
  "icloud.com": "https://www.icloud.com/mail",
}

function inboxUrl(email: string): string {
  return WEBMAIL[email.split("@")[1] ?? ""] ?? "mailto:"
}

/** Counts down from the server's wait, so the browser's clock never decides when Resend opens. */
function useCountdown() {
  const [left, setLeft] = useState(0)
  const [deadline, setDeadline] = useState<number | null>(null)
  const start = useCallback((waitMs: number) => {
    setDeadline(performance.now() + waitMs)
    setLeft(Math.ceil(waitMs / 1000))
  }, [])
  useEffect(() => {
    if (deadline === null) return
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
      setLeft(seconds)
      if (seconds === 0) clearInterval(timer)
    }, 250)
    return () => clearInterval(timer)
  }, [deadline])
  return { left, start }
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`

function Slot({ char, isActive, hasFakeCaret, invalid }: SlotProps & { invalid: boolean }) {
  return (
    <div
      className={cx(
        "relative flex h-14 flex-1 items-center justify-center rounded-10 border bg-field text-24 font-semibold text-ink",
        "transition-[border-color,box-shadow] duration-150 ease-micro motion-reduce:transition-none",
        invalid
          ? "border-error"
          : isActive
            ? "border-focus shadow-[0_0_0_3px_rgb(109_120_213/0.35)]"
            : "border-transparent",
      )}
    >
      {char}
      {hasFakeCaret && (
        <span className="absolute h-6 w-px animate-pulse bg-ink motion-reduce:animate-none" />
      )}
    </div>
  )
}

/** W1.3 to W1.5: enter the code, verifying, and wrong or expired. */
export function Code({ email, next, onChangeEmail, onLoggedIn }: CodeProps) {
  const [value, setValue] = useState("")
  const [tried, setTried] = useState("")
  const [phase, setPhase] = useState<Phase>("typing")
  const [sending, setSending] = useState(false)
  const { left, start } = useCountdown()

  useEffect(() => {
    let live = true
    void fetch(`/api/login/code?email=${encodeURIComponent(email)}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ waitMs: number }>) : null))
      .then((body) => {
        if (live && body) start(body.waitMs)
      })
    return () => {
      live = false
    }
  }, [email, start])

  async function verify(code: string) {
    setPhase("verifying")
    const res = await postJson("/api/login/verify", { email, code, next }).catch(() => null)
    if (res?.ok) {
      const body = (await res.json()) as { next: string }
      startSession()
      rememberLogin(email, false)
      onLoggedIn(body.next)
      return
    }
    const body = res ? ((await res.json().catch(() => ({}))) as { code?: string }) : {}
    // The field empties so the next digit or paste starts a fresh code; the tried digits stay drawn.
    setTried(code)
    setValue("")
    setPhase(body.code === "other_browser" || body.code === "too_fast" ? body.code : "wrong")
  }

  async function resend() {
    setSending(true)
    const result = await sendCode(email).catch(() => null)
    setSending(false)
    if (!result) return
    if ("waitMs" in result) start(result.waitMs)
    if (result.ok) {
      setValue("")
      setTried("")
      setPhase("typing")
    }
  }

  const failed = phase === "wrong" || phase === "other_browser" || phase === "too_fast"
  const openEmail = (
    <Button
      variant="outline"
      size="lg"
      className="w-full"
      onClick={() => window.open(inboxUrl(email), "_blank", "noopener")}
    >
      <Mail aria-hidden className="size-4" />
      <Trans>Open email</Trans>
    </Button>
  )

  return (
    <>
      <AuthTitle>
        <Trans>Check your email</Trans>
      </AuthTitle>
      <p className="mt-2 text-15 text-ink-secondary">
        <Trans>We sent a 6-digit code to</Trans>{" "}
        <span className="font-medium text-ink">{email}</span>{" "}
        <button
          type="button"
          onClick={onChangeEmail}
          className="font-medium text-ink underline-offset-2 hover:underline"
        >
          <Trans>Change</Trans>
        </button>
      </p>
      <OTPInput
        maxLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        aria-label={t`6-digit code`}
        noScriptCSSFallback={null}
        value={value}
        onChange={(next) => {
          setValue(next)
          if (failed) setPhase("typing")
        }}
        onComplete={(code: string) => void verify(code)}
        disabled={phase === "verifying"}
        containerClassName="mt-8 flex gap-2"
        render={({ slots }) => (
          <>
            {slots.map((slot, index) => (
              <Slot
                key={index}
                {...slot}
                char={slot.char ?? (failed ? (tried[index] ?? null) : null)}
                invalid={failed}
              />
            ))}
          </>
        )}
      />

      {phase === "verifying" && (
        <p role="status" className="mt-5 flex items-center gap-2 text-14 font-medium text-ink">
          <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          <Trans>Verifying</Trans>
        </p>
      )}

      {failed && (
        <>
          <ErrorRow>
            <CircleAlert aria-hidden className="size-4 shrink-0" />
            {phase === "wrong"
              ? t`That code is wrong or expired.`
              : phase === "too_fast"
                ? t`Too many tries from this network. Wait a few minutes, then try again.`
                : t`This code was sent to another browser. Send a new code here.`}
          </ErrorRow>
          <div className="mt-5 flex flex-col gap-2">
            <Button
              variant="accent"
              size="lg"
              className="w-full"
              disabled={sending || left > 0}
              onClick={() => void resend()}
            >
              {left > 0 ? t`Send a new code in ${clock(left)}` : t`Send a new code`}
            </Button>
            {openEmail}
          </div>
        </>
      )}

      {phase === "typing" && (
        <>
          <div className="mt-6">{openEmail}</div>
          <p className="mt-4 text-14 text-ink-muted">
            <Trans>Didn't get it? </Trans>
            {left > 0 ? (
              <span aria-live="polite">
                <Trans>Resend in {clock(left)}</Trans>
              </span>
            ) : (
              <button
                type="button"
                disabled={sending}
                onClick={() => void resend()}
                className="font-medium text-ink underline-offset-2 hover:underline"
              >
                <Trans>Resend</Trans>
              </button>
            )}
          </p>
        </>
      )}
    </>
  )
}
