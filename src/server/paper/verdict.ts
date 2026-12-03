import { type FitVerdict, fitVerdict } from "../../domain/paper/fit.ts"
import type { SheetLayout } from "./pdf.ts"

/**
 * The authoritative "fits one page" answer for one document version. Chromium paginates the
 * same layout into the PDF, so `pages` is the page count the download will have.
 */
export function verdictOf(layout: SheetLayout, version: number): FitVerdict {
  const fit = fitVerdict(layout.contentPx, layout.availablePx, layout.linePx)
  const overflowPx = Math.max(0, layout.contentPx - layout.availablePx)
  return {
    version,
    fits: fit.kind !== "over",
    overflowPx: Number(overflowPx.toFixed(2)),
    pages: fit.kind === "over" ? Math.ceil(layout.contentPx / layout.availablePx) : 1,
    contentPx: Number(layout.contentPx.toFixed(2)),
    availablePx: layout.availablePx,
    linePx: layout.linePx,
  }
}
