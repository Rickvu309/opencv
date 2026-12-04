/** How a CV sits against its one page. The browser's FitHint and the server's FitVerdict share it. */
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

/** The server's verdict for one document version of a Paper, in the kept view. */
export type FitVerdict = {
  readonly version: number
  readonly fits: boolean
  readonly overflowPx: number
  readonly pages: number
  readonly contentPx: number
  readonly availablePx: number
  readonly linePx: number
}
