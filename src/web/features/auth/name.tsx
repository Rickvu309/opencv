import { Trans } from "@lingui/react/macro"
import { useId, useState } from "react"
import { Button } from "../../ui/button.tsx"
import { Input } from "../../ui/input.tsx"
import { postJson } from "../../lib/session.ts"
import { AuthTitle, ErrorRow } from "./layout.tsx"

/** W1.6: the first log-in asks for a name, unless Google gave one. */
export function Name({
  initial = "",
  onDone,
}: {
  initial?: string
  onDone: (name: string) => void
}) {
  const inputId = useId()
  const [name, setName] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState("")

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setProblem("")
    const res = await postJson("/api/me/name", { name }).catch(() => null)
    setSaving(false)
    if (res?.ok) return onDone(((await res.json()) as { name: string }).name)
    const body = res ? ((await res.json().catch(() => ({}))) as { message?: string }) : {}
    setProblem(body.message ?? "We couldn't save your name. Try again.")
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <AuthTitle>
        <Trans>What's your name?</Trans>
      </AuthTitle>
      <label htmlFor={inputId} className="mt-8 block text-13 font-medium text-ink-secondary">
        <Trans>Full name</Trans>
      </label>
      <Input
        id={inputId}
        size="lg"
        autoComplete="name"
        autoFocus
        className="mt-1.5 w-full"
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-invalid={problem ? true : undefined}
      />
      {problem && <ErrorRow>{problem}</ErrorRow>}
      <Button
        type="submit"
        variant="accent"
        size="lg"
        className="mt-4 w-full"
        disabled={saving || name.trim() === ""}
      >
        <Trans>Continue</Trans>
      </Button>
    </form>
  )
}
