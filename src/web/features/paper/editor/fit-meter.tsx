import { Plugin } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { useSyncExternalStore } from "react"
import { cx } from "../../../ui/cx.ts"
import { whenIdle } from "./idle.ts"

export type Fit =
  | { readonly kind: "fits" }
  | { readonly kind: "almost" }
  | { readonly kind: "over"; readonly lines: number }

/** "Almost full" means the content ends within one line of the bottom margin. */
export function fitVerdict(contentPx: number, availablePx: number, linePx: number): Fit {
  const over = contentPx - availablePx
  if (over > 0.5) return { kind: "over", lines: Math.ceil(over / linePx) }
  if (-over < linePx) return { kind: "almost" }
  return { kind: "fits" }
}

export function fitLabel(fit: Fit): string {
  if (fit.kind === "fits") return "Fits"
  if (fit.kind === "almost") return "Almost full"
  return fit.lines === 1 ? "1 line over" : `${fit.lines} lines over`
}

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
  if (!sheet || !last) return null
  const style = getComputedStyle(sheet)
  const available =
    Number.parseFloat(style.getPropertyValue("--paper-height")) -
    Number.parseFloat(style.paddingTop) -
    Number.parseFloat(style.paddingBottom)
  const content = last.offsetTop + last.offsetHeight
  const line = Number.parseFloat(getComputedStyle(editable).lineHeight)
  return fitVerdict(content, available, line)
}

/** Holds the verdict, so a new one re-renders the meter alone. */
export class FitStore {
  private fit: Fit | null = null
  private readonly listeners = new Set<() => void>()

  get = (): Fit | null => this.fit

  set(fit: Fit): void {
    if (this.fit && fitLabel(this.fit) === fitLabel(fit)) return
    this.fit = fit
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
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
      return {
        update: (_view, prev) => {
          if (_view.state.doc !== prev.doc && !_view.composing) schedule()
        },
        destroy: () => {
          cancel?.()
          document.fonts?.removeEventListener("loadingdone", schedule)
        },
      }
    },
  })
}

/** The bottom margin line and the verdict beside it. Red once text runs past the margin. */
export function FitMeter({ store }: { store: FitStore }) {
  const fit = useSyncExternalStore(store.subscribe, store.get)
  if (!fit) return null
  const over = fit.kind === "over"
  return (
    <div aria-hidden={false} className="paper-fit" data-over={over || undefined}>
      <span role="status" className={cx("paper-fit-label", over && "text-error")}>
        {fitLabel(fit)}
      </span>
    </div>
  )
}
