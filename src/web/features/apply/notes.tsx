import { useEffect, useRef, useState } from "react"
import { NOTE_MAX } from "../../../domain/apply/commands/job-edit.ts"
import type { Job } from "../../../domain/apply/job.ts"
import { JOB_PAGE } from "../../i18n/apply.ts"
import type { SendJob } from "./job-detail.tsx"

const SAVE_AFTER_MS = 800

/**
 * The job's note. It saves a moment after typing stops, on blur and when the page closes,
 * never in the middle of a Vietnamese IME composition, and always as NFC.
 */
export function Notes({ job, send }: { job: Job; send: SendJob }) {
  const [text, setText] = useState(job.note)
  const saved = useRef(job.note)
  const composing = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef({ text, send })
  useEffect(() => {
    latest.current = { text, send }
  })

  const save = () => {
    window.clearTimeout(timer.current)
    const { text: current, send: sendNow } = latest.current
    const note = current.normalize("NFC")
    if (note === saved.current) return
    saved.current = note
    void sendNow("job.edit", { patch: { note } })
  }

  // Another device's edit arrives with a refetch; take it unless the person is mid-sentence.
  useEffect(() => {
    if (job.note !== saved.current && document.activeElement?.id !== "job-note") {
      saved.current = job.note
      setText(job.note)
    }
  }, [job.note])

  // biome-ignore lint/correctness/useExhaustiveDependencies: flush once, on the way out
  useEffect(() => save, [])

  return (
    <section className="mt-6">
      <label htmlFor="job-note" className="text-14 font-semibold text-ink">
        {JOB_PAGE.notes}
      </label>
      <textarea
        id="job-note"
        value={text}
        maxLength={NOTE_MAX}
        placeholder={JOB_PAGE.notePlaceholder}
        rows={3}
        onChange={(e) => {
          setText(e.target.value)
          window.clearTimeout(timer.current)
          if (!composing.current) timer.current = window.setTimeout(save, SAVE_AFTER_MS)
        }}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={() => {
          composing.current = false
          timer.current = window.setTimeout(save, SAVE_AFTER_MS)
        }}
        onBlur={save}
        className="mt-2 field-sizing-content block min-h-16 w-full resize-none rounded-10 border border-line bg-card px-3.5 py-3 text-16 text-ink outline-none sm:text-15 placeholder:text-ink-muted focus:border-focus"
      />
    </section>
  )
}
