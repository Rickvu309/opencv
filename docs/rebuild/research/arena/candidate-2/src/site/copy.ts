/**
 * How kept landing copy that contradicts the new product is handled.
 *
 * "Keep the old landing" = keep its pages, layout, visual identity, blog and stories format. It does NOT mean keep every sentence:
 * landing-report lists claims about a product that no longer exists (Saved/Inbox/Pitch, daily Light/Max caps, card billing, a
 * logo strip of trademarks, stories with no record they are real). Two mechanisms, one build gate.
 *
 *  M1  Vocabulary is TOKENISED. Copy that names a stage, plan or price is written with tokens and rendered from the same
 *      tables the app uses, so "Saved" cannot be typed. Rewrites become one-line token edits.
 *  M2  Everything else is a CLAIM with a verdict. The prerender step refuses to emit a page whose claims are not all
 *      "keep" or "rewrite"; "remove" and "unreviewed" are build errors once `LAUNCH=1`.
 */
import { STAGES, type StageId } from "../apply/stages";
import { PLANS, type PlanId } from "../coach/plans";
import type { LandingPath } from "./routes";

export type Token =
  | { readonly t: "stage"; readonly id: StageId }
  | { readonly t: "plan"; readonly id: PlanId }
  | { readonly t: "price"; readonly id: PlanId };
export type Rich = readonly (string | Token)[];

export const stage = (id: StageId): Token => ({ t: "stage", id });
export const price = (id: PlanId): Token => ({ t: "price", id });

export function render(parts: Rich): string {
  return parts
    .map((p) => (typeof p === "string" ? p : p.t === "stage" ? STAGES[p.id].label.message : p.t === "plan" ? PLANS[p.id].label : `$${PLANS[p.id].priceUsdPerMonth}`))
    .join("");
}

export type Verdict =
  | { readonly v: "keep" }
  | { readonly v: "rewrite"; readonly to: Rich }
  | { readonly v: "remove"; readonly why: "old-product" | "unverifiable" | "trademark" | "not-offered" }
  | { readonly v: "unreviewed" };

export interface Claim { readonly id: string; readonly page: LandingPath | `/blog/${string}`; readonly text: string; readonly verdict: Verdict }

/** Mockups of the old UI (hero board with Saved..Offer, old job page, phone scenes). They cannot be tokenised, so they are gated by review against a board. */
export interface Figure {
  readonly id: string;
  readonly depicts: "old-ui";
  readonly replacement: { readonly board: `W${number}.${number}` } | null;
  readonly status: "blocked" | "approved";
}

export function launchBlockers(claims: readonly Claim[], figures: readonly Figure[]): readonly string[] {
  return [
    ...claims.filter((c) => c.verdict.v === "unreviewed" || c.verdict.v === "remove").map((c) => `claim ${c.id} on ${c.page}`),
    ...figures.filter((f) => f.status !== "approved").map((f) => `figure ${f.id}`),
  ];
}

/** Pages the W1 footer links to that do not exist yet (open issue #652). Without them sign-in asks users to accept nothing. */
export const REQUIRED_LEGAL_PATHS = ["/terms", "/privacy"] as const satisfies readonly LandingPath[];
