import { z } from "zod";
import type { AnyCommand } from "../../domain/change/index.ts";
import type { ChatScope, RunEventBody } from "../../domain/coach/index.ts";
import type { ProposalId, RunId, ToolUseId, UserId } from "../../domain/ids.ts";
import { ALL_COMMANDS } from "../../domain/registry.ts";
import type { Clock } from "../../domain/time.ts";

/** Anthropic tool names must match ^[a-zA-Z0-9_-]{1,64}$. "job.move" is not a legal name. */
const TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/;

export type ToolCtx = {
  readonly userId: UserId;
  readonly runId: RunId;
  readonly toolUseId: ToolUseId;
  readonly scope: ChatScope;
  readonly clock: Clock;
};

/**
 * What a tool hands back. `forModel` becomes the tool_result content (JSON text, is_error for
 * refusals). `events` go to coach_run_events in the same transaction as the tool's write.
 */
export type ToolOutcome =
  | { readonly kind: "ok"; readonly forModel: unknown; readonly events: readonly RunEventBody[] }
  | { readonly kind: "refused"; readonly forModel: unknown; readonly events: readonly RunEventBody[] }
  | { readonly kind: "proposed"; readonly proposalId: ProposalId; readonly forModel: unknown; readonly events: readonly RunEventBody[] };

/** Every tool, whatever its source, has this shape. The run loop knows nothing else. */
export interface CoachTool<In> {
  readonly name: string;
  readonly description: string;
  readonly input: z.ZodType<In>;
  execute(input: In, ctx: ToolCtx): Promise<ToolOutcome>;
}
export type AnyTool = CoachTool<unknown>;

/** The Anthropic tool definition sent on every request. Sorted, stable bytes: it sits in the cached prefix. */
export type ToolDefinition = { readonly name: string; readonly description: string; readonly input_schema: Record<string, unknown>; readonly strict: true };

/**
 * Command -> tool. Name "job.move" -> "job_move". Policy:
 *   auto    -> dispatch with actor coach and CommandId = deriveCommandId({ kind: "coach_tool", runId, toolUseId }),
 *              so a retried tool call after a crash is a replay, not a second write.
 *   confirm -> insert coach_proposals { id: derived, command, input, expect: located rows' versions },
 *              emit a proposal event, return "proposed: waiting for the person". Nothing changes yet.
 */
export function commandTool(command: AnyCommand): AnyTool | null {
  if (command.coach.tool === "never") return null;
  // TODO: return { name: toolName(command.name), description: command.coach.describe, input: command.input, execute }
  throw new Error("not implemented");
}

export function toolName(commandName: string): string {
  const name = commandName.replace(/\./g, "_");
  if (!TOOL_NAME.test(name)) throw new Error(`illegal tool name ${name}`);
  return name;
}

/**
 * zod -> strict-mode JSON Schema. z.toJSONSchema emits `oneOf` for discriminated unions
 * (verified on zod 4.6.7); strict tool use supports `anyOf`, not `oneOf`, so the generator
 * rewrites oneOf to anyOf (equivalent here: variants are disjoint by their literal discriminant).
 * It refuses, at boot, any schema with recursion, an optional property (strict needs every
 * property required; use .nullable()), or `additionalProperties` other than false.
 */
export function strictSchema(input: z.ZodType): Record<string, unknown> {
  void input;
  throw new Error("not implemented");
}

/**
 * The catalog is DERIVED, never listed by hand:
 *   ALL_COMMANDS with coach.tool !== "never"  (job_move, job_add, paper_duplicate, ...)
 * + PAPER_TOOLS from server/paper/coach-ops.ts (read_paper, replace_text, insert_block, delete_block, move_block, check_fit)
 * + READ_TOOLS (read_board, read_job, read_attachment, capture_job_post, ask_question)
 * filtered by scope (a global chat gets no Paper write tools until a Paper is attached).
 * Boot fails if two tools share a name.
 */
export function buildCatalog(scope: ChatScope, sources: { readonly paper: readonly AnyTool[]; readonly read: readonly AnyTool[] }): readonly AnyTool[] {
  void scope;
  const fromCommands = (ALL_COMMANDS as readonly AnyCommand[]).map(commandTool).filter((t): t is AnyTool => t !== null);
  void fromCommands;
  void sources;
  throw new Error("not implemented");
}

export function definitions(catalog: readonly AnyTool[]): readonly ToolDefinition[] {
  return [...catalog]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({ name: t.name, description: t.description, input_schema: strictSchema(t.input), strict: true }));
}

/**
 * Parse the model's input with the tool's zod schema (strict mode guarantees the shape; zod
 * adds brands and refinements), then execute. Untrusted content (job posts, attachments) never
 * reaches here as instructions: it arrives as document blocks in the prompt.
 */
export async function executeTool(catalog: readonly AnyTool[], name: string, rawInput: unknown, ctx: ToolCtx): Promise<ToolOutcome> {
  void catalog;
  void name;
  void rawInput;
  void ctx;
  throw new Error("not implemented");
}

/**
 * Approve: dispatch the stored input unchanged with actor coach_approved, CommandId derived from
 * the proposal, and the stored `expect` versions, so a job moved by hand since refuses out_of_date.
 * Deny: mark denied. Both idempotent. The resulting receipt carries the run id, so the run's
 * "Undo changes" includes approved proposals.
 */
export async function resolveProposal(userId: UserId, proposalId: ProposalId, decision: "approve" | "deny"): Promise<{ readonly status: "applied" | "denied" | "stale" }> {
  void userId;
  void proposalId;
  void decision;
  throw new Error("not implemented");
}
