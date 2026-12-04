import { i18n } from "@lingui/core"
import { t } from "@lingui/core/macro"
import { useRouter } from "@tanstack/react-router"
import { useRef, useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import { SETTINGS } from "../../i18n/settings.ts"
import { usePersonCache } from "../../lib/person-query.ts"
import { forgetLogin, personFetch, postJson } from "../../lib/session.ts"
import { Button } from "../../ui/button.tsx"
import { Input } from "../../ui/input.tsx"
import { toast } from "../../ui/toast.tsx"
import { DeleteAccountDialog } from "./delete-account.tsx"
import { ACCOUNT, type Account, Group, Row, SettingsPage, useAccount } from "./page.tsx"

const COPY = SETTINGS.account

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase())
    .slice(0, 2)
    .join("") || "?"

/** W6.4: profile, email by code, export, Log out and Delete account. */
export function AccountSettings({ userId }: { userId: UserId }) {
  const account = useAccount(userId)
  const [deleting, setDeleting] = useState(false)
  const data = account.data
  return (
    <SettingsPage title={t`Account`}>
      {data && (
        <>
          <Group label={COPY.profile}>
            <Profile userId={userId} account={data} />
            <NameRow userId={userId} name={data.name} />
            <EmailRow userId={userId} email={data.email} />
          </Group>
          <Group label={COPY.data}>
            <ExportRow userId={userId} />
            <LogOutRow />
            <Row title={COPY.deleteAccount} hint={COPY.deleteHint}>
              <Button variant="danger" size="sm" onClick={() => setDeleting(true)}>
                {COPY.deleteAccount}
              </Button>
            </Row>
          </Group>
          <DeleteAccountDialog open={deleting} onOpenChange={setDeleting} />
        </>
      )}
    </SettingsPage>
  )
}

function Profile({ userId, account }: { userId: UserId; account: Account }) {
  const cache = usePersonCache(userId)
  const router = useRouter()
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function upload(picked: File) {
    setBusy(true)
    const form = new FormData()
    form.set("file", picked)
    const res = await personFetch(userId, "/api/account/photo", {
      method: "POST",
      body: form,
    }).catch(() => null)
    setBusy(false)
    if (!res?.ok) return void toast(COPY.photoFailed)
    const { image } = (await res.json()) as { image: string }
    cache.set<Account>(ACCOUNT, (data) => data && { ...data, image })
    await router.invalidate()
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      {account.image ? (
        <img src={account.image} alt="" className="size-12 shrink-0 rounded-full object-cover" />
      ) : (
        <span
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-selected text-15 font-semibold text-ink-secondary"
        >
          {initials(account.name)}
        </span>
      )}
      <div className="flex min-w-0 grow basis-[10rem] flex-col gap-0.5">
        <p className="truncate text-14 font-medium text-ink">{account.name}</p>
        <p className="truncate text-13 text-ink-muted">{account.email}</p>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          e.target.value = ""
          if (picked) void upload(picked)
        }}
      />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => file.current?.click()}>
        {COPY.changePhoto}
      </Button>
    </div>
  )
}

function NameRow({ userId, name }: { userId: UserId; name: string }) {
  const cache = usePersonCache(userId)
  const router = useRouter()
  const [value, setValue] = useState(name)

  async function save() {
    const next = value.trim()
    if (!next || next === name) return setValue(name)
    const res = await postJson("/api/me/name", { name: next }).catch(() => null)
    if (!res?.ok) {
      setValue(name)
      return void toast(SETTINGS.saveFailed)
    }
    cache.set<Account>(ACCOUNT, (data) => data && { ...data, name: next })
    await router.invalidate()
  }

  return (
    <Row title={<label htmlFor="account-name">{COPY.name}</label>}>
      <Input
        id="account-name"
        className="w-[240px]"
        value={value}
        maxLength={80}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
          if (e.key === "Escape") setValue(name)
        }}
      />
    </Row>
  )
}

type EmailStep =
  | { readonly kind: "idle" }
  | { readonly kind: "email" }
  | { readonly kind: "code"; readonly email: string }

/** "Change email": the new address takes effect only after its code is entered. */
function EmailRow({ userId, email }: { userId: UserId; email: string }) {
  const cache = usePersonCache(userId)
  const router = useRouter()
  const [step, setStep] = useState<EmailStep>({ kind: "idle" })
  const [value, setValue] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reset = () => {
    setStep({ kind: "idle" })
    setValue("")
    setError(null)
  }

  async function submit() {
    setBusy(true)
    setError(null)
    const res =
      step.kind === "email"
        ? await postJson("/api/account/email/code", {
            email: value.trim(),
            locale: i18n.locale,
          }).catch(() => null)
        : await postJson("/api/account/email", { code: value.trim() }).catch(() => null)
    setBusy(false)
    const body = ((await res?.json().catch(() => null)) ?? {}) as {
      code?: string
      sentTo?: string
      email?: string
    }
    if (!res?.ok) {
      const code = res?.status === 400 && step.kind === "email" ? "schema" : (body.code ?? "failed")
      return setError(COPY.emailErrors[code] ?? COPY.emailErrors.failed ?? null)
    }
    if (step.kind === "email" && body.sentTo) {
      setStep({ kind: "code", email: body.sentTo })
      setValue("")
      return
    }
    if (body.email) {
      const changed = body.email
      cache.set<Account>(ACCOUNT, (data) => data && { ...data, email: changed })
      reset()
      toast(COPY.emailChanged(changed))
      await router.invalidate()
    }
  }

  if (step.kind === "idle") {
    return (
      <Row title={COPY.email} hint={COPY.emailHint}>
        <Button variant="outline" size="sm" onClick={() => setStep({ kind: "email" })}>
          {COPY.changeEmail}
        </Button>
      </Row>
    )
  }
  const asking = step.kind === "email"
  return (
    <form
      noValidate
      className="flex flex-col gap-2 px-5 py-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label htmlFor="account-email" className="text-13 font-medium text-ink">
        {asking ? COPY.newEmail : COPY.code}
      </label>
      {!asking && <p className="text-12 text-ink-muted">{COPY.codeSentTo(step.email)}</p>}
      <div className="flex items-center gap-2">
        <Input
          id="account-email"
          className="flex-1"
          // biome-ignore lint/a11y/noAutofocus: the person just pressed Change email or Send code.
          autoFocus
          type={asking ? "email" : "text"}
          inputMode={asking ? "email" : "numeric"}
          autoComplete={asking ? "email" : "one-time-code"}
          placeholder={asking ? email : "123456"}
          maxLength={asking ? 320 : 6}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "account-email-error" : undefined}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError(null)
          }}
        />
        <Button type="button" variant="text" size="sm" onClick={reset}>
          {COPY.cancel}
        </Button>
        <Button type="submit" variant="dark" size="sm" disabled={busy || !value.trim()}>
          {asking ? COPY.sendCode : COPY.confirm}
        </Button>
      </div>
      {error && (
        <p id="account-email-error" role="alert" className="text-12 text-error">
          {error}
        </p>
      )}
    </form>
  )
}

function ExportRow({ userId }: { userId: UserId }) {
  const [busy, setBusy] = useState(false)

  async function download() {
    setBusy(true)
    const res = await personFetch(userId, "/api/account/export").catch(() => null)
    if (!res?.ok) {
      setBusy(false)
      return void toast(COPY.exportFailed)
    }
    const name =
      /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ??
      "opencv-export.zip"
    const url = URL.createObjectURL(await res.blob())
    const link = document.createElement("a")
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    setBusy(false)
  }

  return (
    <Row title={COPY.exportTitle} hint={COPY.exportHint}>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void download()}>
        {busy ? COPY.exporting : COPY.export}
      </Button>
    </Row>
  )
}

function LogOutRow() {
  const router = useRouter()
  async function logOut() {
    await postJson("/api/auth/sign-out", {})
    // Leave the shell first: clearing its queries while it is mounted refetches them as nobody.
    await router.navigate({ to: "/login" })
    forgetLogin()
  }
  return (
    <Row title={COPY.logOut} hint={COPY.logOutHint}>
      <Button variant="outline" size="sm" onClick={() => void logOut()}>
        {COPY.logOut}
      </Button>
    </Row>
  )
}
