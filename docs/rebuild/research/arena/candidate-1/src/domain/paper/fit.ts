import type { PaperId } from "../ids.ts";
import type { Instant } from "../time.ts";
import type { Design } from "./schema.ts";

export type FitStatus = { readonly kind: "fits" } | { readonly kind: "almost_full" } | { readonly kind: "over"; readonly lines: number };

/**
 * The authoritative verdict: server Chromium, print page, kept projection, fonts ready.
 * Keyed by (paperId, version); version covers design because design is in doc attrs.
 * `check_fit` and Download trust only this type.
 */
export type FitVerdict = {
  readonly source: "server";
  readonly paperId: PaperId;
  readonly version: number;
  readonly status: FitStatus;
  readonly overflowPx: number;
  readonly pages: number;
  readonly measuredAt: Instant;
};

/**
 * The editor's per-frame hint. A different type, so a hint can never be passed where a verdict
 * is required. Shown until a verdict for the same version arrives, then replaced.
 */
export type FitHint = { readonly source: "client"; readonly version: number; readonly status: FitStatus; readonly overflowPx: number };

/**
 * Band: overflow <= 0 and within one body line of the bottom is "almost_full"; overflow > 0 is
 * "over" by ceil(overflowPx / linePx). The one-line band width is what G1c must confirm.
 */
export function fitStatus(contentPx: number, availablePx: number, linePx: number): FitStatus {
  const overflow = contentPx - availablePx;
  if (overflow > 0) return { kind: "over", lines: Math.ceil(overflow / linePx) };
  return -overflow <= linePx ? { kind: "almost_full" } : { kind: "fits" };
}

/**
 * Fit to one page: the design steps to try, in order (density, then margins, then size).
 * The caller applies the first step whose verdict fits, as ONE DocAttrStep transaction, so one
 * Undo restores the old design. Returns [] when nothing smaller exists.
 */
export function fitAssistSteps(design: Design): readonly Design[] {
  void design;
  throw new Error("not implemented");
}
