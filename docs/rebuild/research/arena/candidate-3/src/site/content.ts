import type { PlanId } from "../account"
import type { StageId } from "../apply/shared"

/**
 * How the kept landing stays honest. Copy is data; every product claim is typed by where its
 * truth comes from, and the build fails on a claim with no source.
 *
 *   derived:stages  text built from STAGES (labels, order, count)
 *   derived:plans   price, limits and "waitlist" built from PLANS
 *   editorial       marketing voice with no product fact in it (kept as written)
 *   needs-evidence  testimonials, outcome stats, customer logos: withheld until evidence exists
 */
export type ClaimSource =
  | { readonly kind: "derived:stages" }
  | { readonly kind: "derived:plans"; readonly plan: PlanId }
  | { readonly kind: "editorial" }
  | { readonly kind: "needs-evidence"; readonly evidence: string | null }

export type Block =
  | { readonly t: "text"; readonly text: string; readonly source: ClaimSource }
  /** Stage names are never typed in prose: `{ t: "stage" }` renders STAGES[id].label. */
  | { readonly t: "stage"; readonly id: StageId }
  | { readonly t: "cta"; readonly label: string; readonly to: "sign-in" | "waitlist" }
  | { readonly t: "figure"; readonly figure: FigureId }
  | { readonly t: "testimonial"; readonly person: string; readonly quote: string; readonly source: ClaimSource }

/** A figure is either rebuilt on STAGES + fixtures ("current") or kept off the page ("retired"). */
export type FigureId = { readonly id: string; readonly status: "current" | "retired" }

export interface PageSpec {
  readonly path: string
  readonly title: string
  readonly description: string
  readonly blocks: readonly Block[]
  readonly noindex?: boolean
}

export interface Violation {
  readonly path: string
  readonly rule: "legacy-vocab" | "unsourced-claim" | "plan-mismatch" | "retired-figure" | "broken-link" | "trademark-logo"
  readonly detail: string
}

/** Words that name the old product. Plain prose containing one fails the build. */
export const LEGACY_VOCAB = ["Inbox", "Pitch", "Proof", "Light mode", "Max mode", "daily cap", "Saved"] as const

/**
 * Runs inside the prerender script, before any file is written. Pure over PageSpec[].
 * Rules:
 *  - legacy-vocab: no text block contains LEGACY_VOCAB (stage names come only from { t: "stage" })
 *  - unsourced-claim: testimonial / logo / outcome-stat blocks need evidence, else they are dropped, not shown
 *  - plan-mismatch: any "$", "Free", "Pro", "waitlist" text must be derived:plans, and match PLANS
 *  - retired-figure: figures with status "retired" cannot be referenced
 *  - broken-link: every cta target and href resolves to SITE_PATHS, SITE_PREFIXES or APP_PREFIXES
 */
export function auditPages(pages: readonly PageSpec[]): readonly Violation[] {
  throw new Error("not implemented")
}
