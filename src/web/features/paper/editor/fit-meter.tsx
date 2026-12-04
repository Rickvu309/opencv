import { t } from "@lingui/core/macro"
import { Plugin } from "@tiptap/pm/state"
import { FileCheck, FileExclamationPoint } from "lucide-react"
import type { EditorView } from "@tiptap/pm/view"
import { useSyncExternalStore } from "react"
import { type Fit, type FitVerdict, fitVerdict, sameFit } from "../../../../domain/paper/fit.ts"
import { type Design, SIZES } from "../../../../domain/paper/templates.ts"
import { fitLabel } from "../../../i18n/paper.ts"
import { cx } from "../../../ui/cx.ts"
import { type Command, designOf, setDesign } from "./commands.ts"
import { whenIdle } from "./idle.ts"

/**
 * The client's FitHint. The editable sits in the sheet's padding box, so its content height
 * against the sheet's inner height says how far the text runs past the bottom margin. Layout
 * sizes ignore the zoom transform. Measured when the main thread is idle, so reading layout
 * never lands in a keystroke's frame, and never while composing.
 */
function measure(view: EditorView): Fit | null {
  const editable = view.dom as HTMLElement
  const sheet = editable.closest<HTMLElement>(".paper-sheet")
  const last = editable.lastElementChild as HTMLElement | null
  // Write view reflows the text off the page, so only the server's verdict counts there.
  if (!sheet || !last || sheet.classList.contains("paper-write")) return null
  const style = getComputedStyle(sheet)
  const available =
    Number.parseFloat(style.getPropertyValue("--paper-height")) -
    Number.parseFloat(style.paddingTop) -
    Number.parseFloat(style.paddingBottom)
  const content = last.offsetTop + last.offsetHeight
  const line = Number.parseFloat(getComputedStyle(editable).lineHeight)
  return fitVerdict(content, available, line)
}

type Shown = { readonly fit: Fit; readonly source: "hint" | "server" }

/**
 * Holds what the meter shows: the server's FitVerdict for the current version once it arrives,
 * else the client's FitHint. Any document change makes the server's verdict stale.
 */
export class FitStore {
  private hint: Fit | null = null
  private server: Fit | null = null
  private shown: Shown | null = null
  private readonly listeners = new Set<() => void>()

  get = (): Shown | null => this.shown

  set(fit: Fit): void {
    this.hint = fit
    this.show()
  }

  setServer(verdict: FitVerdict): void {
    this.server = fitVerdict(verdict.contentPx, verdict.availablePx, verdict.linePx)
    this.show()
  }

  stale(): void {
    if (!this.server) return
    this.server = null
    this.show()
  }

  private show(): void {
    const fit = this.server ?? this.hint
    if (!fit) return
    const source = this.server ? "server" : "hint"
    if (this.shown && this.shown.source === source && sameFit(this.shown.fit, fit)) return
    this.shown = { fit, source }
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}

const DENSITIES: readonly Design["density"][] = ["roomy", "normal", "compact"]
const MARGINS: readonly Design["margins"][] = ["wide", "normal", "narrow"]

/** Each tighter design in turn: density first, then margins, then size. */
export function tighterDesigns(design: Design): Design[] {
  const out: Design[] = []
  let current = design
  for (const density of DENSITIES.slice(DENSITIES.indexOf(design.density) + 1)) {
    current = { ...current, density }
    out.push(current)
  }
  for (const margins of MARGINS.slice(MARGINS.indexOf(design.margins) + 1)) {
    current = { ...current, margins }
    out.push(current)
  }
  for (const size of SIZES.slice(0, SIZES.indexOf(design.size)).reverse()) {
    current = { ...current, size }
    out.push(current)
  }
  return out
}

/**
 * "Fit to one page": tries each tighter design on the sheet until the text fits, then applies
 * the first that does (or the tightest) as one design step, so one Undo restores the page.
 */
export const fitToOnePage: Command = (state, dispatch, view) => {
  const sheet = view?.dom.closest<HTMLElement>(".paper-sheet")
  if (!view || !sheet) return false
  const now = measure(view)
  if (!now || now.kind !== "over") return false
  const candidates = tighterDesigns(designOf(state.doc))
  if (candidates.length === 0) return false
  if (!dispatch) return true
  const current = designOf(state.doc)
  const tryOn = (design: Design) => {
    sheet.dataset.density = design.density
    sheet.dataset.margins = design.margins
    sheet.dataset.size = String(design.size).replace(".", "-")
  }
  let chosen = candidates.at(-1) as Design
  for (const design of candidates) {
    tryOn(design)
    const fit = measure(view)
    if (fit && fit.kind !== "over") {
      chosen = design
      break
    }
  }
  tryOn(current)
  return setDesign(chosen)(state, dispatch)
}

/** Waits at most this long for an idle moment before measuring anyway. */
const MEASURE_TIMEOUT_MS = 300

export function fitPlugin(store: FitStore): Plugin {
  return new Plugin({
    view(view) {
      let cancel: (() => void) | null = null
      const schedule = () => {
        cancel ??= whenIdle(() => {
          cancel = null
          if (view.composing) return
          const fit = measure(view)
          if (fit) store.set(fit)
        }, MEASURE_TIMEOUT_MS)
      }
      schedule()
      document.fonts?.addEventListener("loadingdone", schedule)
      // Switching between Write and Page changes the text's width, not the document.
      let width = 0
      const resized = new ResizeObserver(([entry]) => {
        const next = entry?.contentRect.width ?? 0
        if (next === width) return
        width = next
        schedule()
      })
      resized.observe(view.dom)
      return {
        update: (_view, prev) => {
          if (_view.state.doc === prev.doc) return
          store.stale()
          if (!_view.composing) schedule()
        },
        destroy: () => {
          cancel?.()
          resized.disconnect()
          document.fonts?.removeEventListener("loadingdone", schedule)
        },
      }
    },
  })
}

/** The bottom margin line and the verdict beside it. Red once text runs past the margin. */
export function FitMeter({ store }: { store: FitStore }) {
  const shown = useSyncExternalStore(store.subscribe, store.get)
  if (!shown) return null
  const { fit, source } = shown
  const over = fit.kind === "over"
  return (
    <div className="paper-fit" data-over={over || undefined} data-source={source}>
      <span role="status" className={cx("paper-fit-label", over && "text-error")}>
        {fitLabel(fit)}
      </span>
    </div>
  )
}

/**
 * The phone's Page view shows the sheet near half size, where the meter's own label is too
 * small to read, so the verdict sits above the sheet: green when it fits, red once it runs over,
 * with the Format menu's Fit to one page beside it.
 */
export function FitCheck({ store, onFit }: { store: FitStore; onFit: () => void }) {
  const shown = useSyncExternalStore(store.subscribe, store.get)
  const fit = shown?.fit
  const over = fit?.kind === "over"
  const Icon = over ? FileExclamationPoint : FileCheck
  return (
    <div className="flex min-h-9 items-center justify-center gap-3">
      <p
        role="status"
        className={cx(
          "flex items-center gap-1.5 text-14 font-medium",
          over ? "text-error" : fit?.kind === "fits" ? "text-stage-offer" : "text-ink-secondary",
        )}
      >
        {fit && (
          <>
            <Icon size={16} strokeWidth={1.75} aria-hidden />
            {fit.kind === "fits" ? t`Fits on one page` : fitLabel(fit)}
          </>
        )}
      </p>
      {over && (
        <button
          type="button"
          onClick={onFit}
          className="h-9 rounded-full border border-line bg-card px-3 text-13 font-medium text-ink transition-[background-color,scale] duration-(--duration-micro) ease-micro active:scale-[0.97] active:bg-pressed motion-reduce:active:scale-100"
        >
          {t`Fit to one page`}
        </button>
      )}
    </div>
  )
}
