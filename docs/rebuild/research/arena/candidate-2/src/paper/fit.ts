/**
 * Fit. Two verdicts, one shape. The server's is authoritative; the client's is a hint.
 * Both are about a PROJECTION of a VERSION: the plan names neither (D-13). A verdict without them is unusable by the Coach.
 */
import { z } from "zod";
import { PaperId } from "../core/ids";
import { defineQuery } from "../core/command";

export type Projection = "kept" | "original";
export interface FitVerdict {
  readonly paperId: PaperId;
  readonly fits: boolean;
  readonly overflowPx: number;
  readonly pages: number;
  readonly version: number;
  readonly projection: Projection;
  readonly measuredBy: "client" | "server";
}
/** Client label bands. 20px == 1 line at the plan's whole-pixel line height (G1c). */
export type FitBand = { readonly band: "fits" } | { readonly band: "almost" } | { readonly band: "over"; readonly lines: number };

export function bandOf(overflowPx: number, linePx: number): FitBand {
  if (overflowPx <= -linePx) return { band: "fits" };
  if (overflowPx <= 0) return { band: "almost" };
  return { band: "over", lines: Math.ceil(overflowPx / linePx) };
}

/**
 * Coach tool `check_fit`. Contract: returns a verdict for version >= the caller's `atLeastVersion`
 * (the Coach passes the version its last edit returned), waiting on the render queue if needed; else `stale`.
 * The print route that Chromium loads takes (paperId, version, projection) and a one-shot signed token (Chromium has no session).
 */
export const checkFit = defineQuery({
  name: "paper.checkFit",
  input: z.object({ paperId: PaperId, atLeastVersion: z.number().int().nonnegative() }),
  coach: { policy: "auto", alias: "check_fit", describe: "Does this Paper fit one page after my changes? Pass the version your last edit returned." },
  run: async (): Promise<FitVerdict> => { throw new Error("not implemented"); },
});
