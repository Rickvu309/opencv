import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import { ArrowRight, Mail, MessageCircle, Sparkles } from "lucide-react"
import { useRef, useState } from "react"
import { WaitlistEmail } from "../../../domain/commands/waitlist-join.ts"
import type { UserId } from "../../../domain/ids.ts"
import { PRO_PERKS, SETTINGS } from "../../i18n/settings.ts"
import { usePersonCache } from "../../lib/person-query.ts"
import { postJson } from "../../lib/session.ts"
import { toast } from "../../ui/toast.tsx"
import { ACCOUNT, type Account, Perk } from "./page.tsx"

const COPY = SETTINGS.waitlist

/**
 * W6.9: shortens an email in the middle so the start of the name and the whole domain stay
 * readable, "nguyen.thi.minh…@student.ueh.edu.vn". `fits` measures a candidate.
 */
export function middleEllipsis(text: string, fits: (candidate: string) => boolean): string {
  if (fits(text)) return text
  const at = text.lastIndexOf("@")
  const tail = at > 0 && fits(`…${text.slice(at)}`) ? text.slice(at) : text.slice(-8)
  const head = text.slice(0, text.length - tail.length)
  let lo = 0
  let hi = head.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (fits(`${head.slice(0, mid)}…${tail}`)) lo = mid
    else hi = mid - 1
  }
  return `${head.slice(0, lo)}…${tail}`
}

function useMeasure(input: HTMLInputElement | null) {
  const canvas = useRef<CanvasRenderingContext2D | null>(null)
  return (candidate: string) => {
    if (!input) return true
    canvas.current ??= document.createElement("canvas").getContext("2d")
    const ctx = canvas.current
    if (!ctx) return true
    const style = getComputedStyle(input)
    ctx.font = style.font
    const room =
      input.clientWidth -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight)
    return ctx.measureText(candidate).width <= room
  }
}

/** W6.7. Pro is full in v1, so Upgrade puts the person on the Waitlist with an editable email. */
export function WaitlistModal({
  userId,
  open,
  email: initialEmail,
  onClose,
}: {
  userId: UserId
  open: boolean
  email: string
  onClose: () => void
}) {
  const [email, setEmail] = useState(initialEmail)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState<HTMLInputElement | null>(null)
  const cache = usePersonCache(userId)
  const fits = useMeasure(input)

  // Measured while rendering: the ref is set after the first render, which then re-renders.
  const shown = focused || !input ? email : middleEllipsis(email, fits)

  async function join() {
    const parsed = WaitlistEmail.safeParse(email)
    if (!parsed.success) return setError(COPY.invalid)
    setBusy(true)
    const res = await postJson("/api/account/waitlist", {
      commandId: crypto.randomUUID(),
      input: { email: parsed.data },
    }).catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(SETTINGS.saveFailed)
    cache.set<Account>(ACCOUNT, (data) => data && { ...data, waitlist: { email: parsed.data } })
    void cache.invalidate(ACCOUNT)
    onClose()
    toast(SETTINGS.billing.joinedToast)
  }

  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-scrim transition-opacity duration-150 ease-micro data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none" />
        <BaseDialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[400px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-24 bg-card text-center shadow-dialog outline-none transition-[opacity,scale] duration-150 ease-micro data-starting-style:scale-[0.97] data-starting-style:opacity-0 data-ending-style:scale-[0.97] data-ending-style:opacity-0 motion-reduce:transition-none">
          <div className="flex flex-col items-center bg-linear-to-br from-accent-from via-accent-via to-accent-to px-8 pt-8 pb-7">
            <span className="flex size-14 items-center justify-center rounded-full bg-action text-ink-on-dark">
              <MessageCircle aria-hidden size={22} strokeWidth={1.5} />
            </span>
            <span className="mt-3 inline-flex h-[22px] items-center gap-1 rounded-full bg-card px-2.5 text-[11px] font-semibold tracking-wide text-ink">
              <Sparkles aria-hidden size={11} strokeWidth={1.75} />
              {COPY.badge}
            </span>
            <BaseDialog.Title className="mt-3 text-[26px] font-semibold text-ink">
              {COPY.title}
            </BaseDialog.Title>
            <BaseDialog.Description className="mt-2 text-14 text-ink-secondary">
              {COPY.body}
            </BaseDialog.Description>
          </div>
          <form
            noValidate
            className="flex flex-col px-7 pt-6 pb-5 text-left"
            onSubmit={(e) => {
              e.preventDefault()
              void join()
            }}
          >
            <ul className="flex flex-col gap-2.5 rounded-14 bg-panel px-4 py-3.5">
              {PRO_PERKS.map((perk) => (
                <Perk key={perk} filled>
                  {perk}
                </Perk>
              ))}
            </ul>
            <label htmlFor="waitlist-email" className="mt-6 text-13 font-medium text-ink-secondary">
              {COPY.email}
            </label>
            <div className="relative mt-2">
              <Mail
                aria-hidden
                size={15}
                strokeWidth={1.5}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
              />
              <input
                id="waitlist-email"
                ref={setInput}
                type="email"
                autoComplete="email"
                spellCheck={false}
                title={email}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "waitlist-error" : undefined}
                value={shown}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError(null)
                }}
                className="h-11 w-full rounded-10 border border-line bg-card pr-3.5 pl-10 text-16 text-ink outline-none sm:text-14 transition-[border-color,box-shadow] duration-150 ease-micro focus:border-focus focus:ring-2 focus:ring-focus/25"
              />
            </div>
            {error && (
              <p id="waitlist-error" role="alert" className="mt-2 text-12 text-error">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="mt-3 inline-flex h-11 items-center justify-center gap-1.5 rounded-10 bg-linear-to-r from-accent-from via-accent-via to-accent-to text-14 font-semibold text-action shadow-accent transition-[filter,transform] duration-150 ease-micro hover:brightness-[0.98] active:scale-[0.98] disabled:opacity-60 motion-reduce:active:scale-100"
            >
              {COPY.join}
              <ArrowRight aria-hidden size={15} strokeWidth={1.75} />
            </button>
            <p className="mt-5 text-center text-12 text-ink-muted">{COPY.foot}</p>
            <BaseDialog.Close className="mx-auto mt-2 h-8 rounded-6 px-3 text-13 font-medium text-ink-secondary transition-colors duration-150 ease-micro hover:text-ink">
              {COPY.notNow}
            </BaseDialog.Close>
          </form>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
