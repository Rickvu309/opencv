/**
 * Coach tools are DERIVED from the registry by policy; there is no tools.ts that lists them (plan OC-14/15 edit one by hand: D-09).
 * Rules:
 *  T1  A command is a tool iff coach !== "never".
 *  T2  Tool input schema = the command's `input` schema. No commandId is in it (invariant I4).
 *  T3  Tool name = alias ?? name.replace(".", "_"). Collisions fail at boot, not at 2 a.m.
 *  T4  Policy verdict "confirm" never executes: it creates a Proposal guarded by the row versions read at proposal time.
 */
import { z } from "zod";
import type { AnyCommand, CoachVerdict, RowVersion } from "./command";
import type { Json } from "./ids";

export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Json;
  readonly strict: true;
  readonly command: string;
}

export function toolNameOf(def: AnyCommand): string | null {
  if (def.coach === "never") return null;
  return def.coach.alias ?? def.name.replaceAll(".", "_");
}

export function toolsFrom(registry: Readonly<Record<string, AnyCommand>>): readonly ToolSpec[] {
  const out: ToolSpec[] = [];
  const seen = new Map<string, string>();
  for (const def of Object.values(registry)) {
    const name = toolNameOf(def);
    if (name === null || def.coach === "never") continue;
    const clash = seen.get(name);
    if (clash) throw new Error(`tool name ${name} claimed by ${clash} and ${def.name}`);
    seen.set(name, def.name);
    // TODO(strict): post-process for Anthropic strict tool use: additionalProperties:false and required on every object,
    // drop keywords strict mode rejects (pattern/format on some types), inline $refs. Assert in a test per tool.
    out.push({ name, description: def.coach.describe, inputSchema: z.toJSONSchema(def.input) as Json, strict: true, command: def.name });
  }
  return out;
}

export function verdictFor(def: AnyCommand, parsedInput: unknown): CoachVerdict {
  if (def.coach === "never") return "never";
  const p = def.coach.policy;
  return typeof p === "function" ? (p as (i: unknown) => CoachVerdict)(parsedInput) : p;
}

export interface Proposal {
  readonly id: string;
  readonly runId: string;
  readonly toolUseId: string;
  readonly command: string;
  readonly input: Json;
  /** Row versions read when the proposal was made. Approval dispatches with `expect`, so a stale proposal refuses (OC-15 lane 7). */
  readonly expect: readonly RowVersion[];
  readonly status: "pending" | "approved" | "denied" | "stale";
}

export type ToolOutcome =
  | { readonly kind: "result"; readonly content: Json; readonly receiptId: string | null }
  | { readonly kind: "refused"; readonly code: string; readonly message: string }
  | { readonly kind: "needs_approval"; readonly proposal: Proposal };
