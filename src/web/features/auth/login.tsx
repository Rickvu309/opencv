import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useEffect, useId, useState } from "react"
import { Button } from "../../ui/button.tsx"
import { Input } from "../../ui/input.tsx"
import { type GoogleProvider, googleProvider, sendCode, startGoogle } from "../../lib/session.ts"
import { AuthTitle, ErrorRow, GoogleG, Mark } from "./layout.tsx"

export type LoginProps = {
  email?: string
  next?: string
  error?: string
  onCodeSent: (email: string) => void
}

/** W1.1: Google, or an emailed code. */
export function Login({ email: initialEmail = "", next, error, onCodeSent }: LoginProps) {
  const inputId = useId()
  const [email, setEmail] = useState(initialEmail)
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState(
    error === "google" ? "Google didn't finish logging you in. Try again or use your email." : "",
  )
  const [google, setGoogle] = useState<GoogleProvider>(null)

  useEffect(() => {
    void googleProvider().then(setGoogle)
  }, [])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSending(true)
    setProblem("")
    const result = await sendCode(email).catch(() => null)
    setSending(false)
    if (!result)
      return setProblem(t`We couldn't send the code. Check your connection and try again.`)
    if (!result.ok && result.code === "schema") return setProblem(result.message)
    // A code sent moments ago is still good, so a refused resend still goes to the code screen.
    onCodeSent(email.trim().toLowerCase())
  }

  return (
    <>
      <AuthTitle>
        <Trans>Log in to</Trans>
        <span className="flex items-center gap-1.5">
          <Mark size={26} />
          <Trans>opencv</Trans>
        </span>
      </AuthTitle>
      {google && (
        <>
          <Button
            variant="outline"
            size="lg"
            className="mt-8 w-full border-line"
            onClick={() => void startGoogle(next ?? null)}
          >
            <GoogleG />
            <Trans>Continue with Google</Trans>
          </Button>
          <div className="my-5 flex items-center gap-3 text-13 text-ink-muted">
            <span className="h-px flex-1 bg-line" />
            <Trans>or</Trans>
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}
      <form onSubmit={(event) => void submit(event)} className={google ? "" : "mt-8"} noValidate>
        <label htmlFor={inputId} className="text-13 font-medium text-ink-secondary">
          <Trans>Email</Trans>
        </label>
        <Input
          id={inputId}
          size="lg"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={t`name@example.com`}
          className="mt-1.5 w-full"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={problem ? true : undefined}
          required
        />
        {problem && <ErrorRow>{problem}</ErrorRow>}
        <Button
          type="submit"
          variant="accent"
          size="lg"
          className="mt-4 w-full"
          disabled={sending || email.trim() === ""}
        >
          <Trans>Continue with email</Trans>
        </Button>
      </form>
    </>
  )
}
