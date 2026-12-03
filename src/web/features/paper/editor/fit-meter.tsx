import { Plugin } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { cx } from "../../../ui/cx.ts"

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
 * sizes ignore the zoom transform. Measured once per frame and never while composing.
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

export function fitPlugin(onFit: (fit: Fit) => void): Plugin {
  return new Plugin({
    view(view) {
      let frame = 0
      const schedule = () => {
        if (frame) return
        frame = requestAnimationFrame(() => {
          frame = 0
          if (view.composing) return
          const fit = measure(view)
          if (fit) onFit(fit)
        })
      }
      schedule()
      document.fonts?.addEventListener("loadingdone", schedule)
      return {
        update: (_view, prev) => {
          if (!_view.state.doc.eq(prev.doc) && !_view.composing) schedule()
        },
        destroy: () => {
          cancelAnimationFrame(frame)
          document.fonts?.removeEventListener("loadingdone", schedule)
        },
      }
    },
  })
}

/** The bottom margin line and the verdict beside it. Red once text runs past the margin. */
export function FitMeter({ fit }: { fit: Fit | null }) {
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
