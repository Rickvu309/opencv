/**
 * THE stage table. Everything stage-shaped is derived from `STAGES`: the id union, the StageEntry
 * union and its zod schema, board order, the Move-to rail, the Coach `job_move` tool schema,
 * landing-copy tokens, and (via a generator) the DB CHECK. No other file writes a stage id as a literal
 * except fixtures; a lint rule keyed on `StageId` values enforces it (a type test cannot see strings).
 */
import { z } from "zod";
import { PaperId } from "../core/ids";
import { LocalDate } from "../core/time";

/** i18n descriptor. `message` is the English source that Lingui extracts; domain code never calls a translator. */
export interface Msg { readonly message: string }
const msg = (message: string): Msg => ({ message });

/** The board has three reasons (W5.13); the research's fourth, "other", is not drawn and is dropped. See rationale D-21. */
export const CLOSED_REASONS = ["missed_deadline", "not_selected", "withdrew"] as const;
export type ClosedReason = (typeof CLOSED_REASONS)[number];

interface StageSpec<ID extends string, S extends z.ZodRawShape> {
  readonly id: ID;
  readonly label: Msg;
  /** Entry payload. The `to` discriminant is added by `stage()` from `id`, so the key is never hand-synced. */
  readonly entry: z.ZodObject<{ to: z.ZodLiteral<ID> } & S>;
  /** Whether lastActivityAt-based quiet tracking applies (sweep + "Quiet for n"). */
  readonly quiet: boolean;
  /** Steps appended the first time a job enters this stage. */
  readonly seeds: readonly Msg[];
}

function stage<const ID extends string, S extends z.ZodRawShape>(
  id: ID, shape: S, rest: { label: Msg; quiet: boolean; seeds: readonly Msg[] },
): StageSpec<ID, S> {
  return { id, entry: z.object({ to: z.literal(id), ...shape }), ...rest };
}

const spec = [
  stage("not_now", { why: z.enum(["person", "quiet"]) }, { label: msg("Not now"), quiet: false, seeds: [] }),
  stage("maybe", {}, {
    label: msg("Maybe?"), quiet: true,
    seeds: [msg("Save the job post"), msg("Tailor my CV"), msg("Send the application"), msg("Follow up a week later")],
  }),
  stage("applied", { appliedOn: LocalDate, sentPaperId: PaperId.nullable() }, { label: msg("Applied"), quiet: true, seeds: [] }),
  stage("interview", {}, {
    label: msg("Interview"), quiet: false,
    seeds: [msg("Research the company"), msg("Practise three questions"), msg("Bring ...")], // third string: design-spec L139 says "Bring..."; the plan dropped it. D-12
  }),
  stage("offer", {}, { label: msg("Offer"), quiet: false, seeds: [msg("Read the offer letter"), msg("Ask about the start date"), msg("Reply by the deadline")] }),
  stage("closed", { reason: z.enum(CLOSED_REASONS).nullable() }, { label: msg("Closed"), quiet: false, seeds: [] }),
] as const;

type Spec = (typeof spec)[number];
export type StageId = Spec["id"];
export type StageEntry = z.infer<Spec["entry"]>;
export type EntryOf<K extends StageId> = Extract<StageEntry, { to: K }>;

export const STAGES: { readonly [S in Spec as S["id"]]: S } = Object.fromEntries(spec.map((s) => [s.id, s])) as never;
/** Board order. Equals the declaration order above. */
export const STAGE_ORDER: readonly StageId[] = spec.map((s) => s.id);

/** Parses any stage entry. One cast, here, because zod cannot union a mapped tuple; the type is proven by `StageEntry` above. */
export const StageEntry = z.union(spec.map((s) => s.entry) as unknown as [z.ZodType<StageEntry>, z.ZodType<StageEntry>]);

export const isStageId = (s: string): s is StageId => s in STAGES;

/** Only these two stages move to Not now on the sweep; derived, not listed. */
export const QUIET_STAGES: readonly StageId[] = spec.filter((s) => s.quiet).map((s) => s.id);
