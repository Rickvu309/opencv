/*
 * USAGE: declaring, dispatching, receipting and undoing a change; how the Coach gets tools.
 * Written before the types. Each function is a real call site from a later PR.
 */
import { deriveCommandId, type JobId, type PaperId, type RunId, type ToolUseId, type UserId } from "../domain/ids.ts";
import type { ChatScope } from "../domain/coach/index.ts";
import type { Clock, LocalDate } from "../domain/time.ts";
import { commands } from "../web/lib/commands.ts";
import { withUserTx } from "../server/db/index.ts";
import { dispatch, undoRun } from "../server/registry/index.ts";
import { buildCatalog, definitions, executeTool } from "../server/coach/tools.ts";
import { PAPER_TOOLS } from "../server/paper/coach-ops.ts";

type Toast = { show(text: string, action?: { readonly label: string; run(): void }): void; refusal(r: unknown): void };

// 1. OC-07 card menu: Move to > Closed, then the W5.13 toast's Undo. The person never sees a receipt id.
export async function closeFromCardMenu(jobId: JobId, toast: Toast): Promise<void> {
  const res = await commands.send("job.move", { jobId, entry: { to: "closed", reason: null } });
  if (!res.ok) return toast.refusal(res.refusal);
  toast.show("Moved to Closed", { label: "Undo", run: () => void commands.undo(res.receiptId) });
}

// 2. OC-07 W5.18: the dialog confirms, THEN the move is sent. Until then the card is a UI overlay, not a command.
export async function markApplied(jobId: JobId, appliedOn: LocalDate, sentPaperId: PaperId | null): Promise<void> {
  await commands.send("job.move", { jobId, entry: { to: "applied", application: { appliedOn, sentPaperId } } });
}

// 3. OC-13/15 run loop: the tools come from the registry; the loop never names a command.
export async function runOneToolCall(userId: UserId, runId: RunId, toolUseId: ToolUseId, scope: ChatScope, clock: Clock, name: string, input: unknown) {
  const catalog = buildCatalog(scope, { paper: PAPER_TOOLS, read: [] });
  void definitions(catalog); // sent as `tools` on the model request, sorted for the prompt cache
  return executeTool(catalog, name, input, { userId, runId, toolUseId, scope, clock });
}

// 4. The quiet sweep is a system actor dispatching the same command, with a derived CommandId.
export async function sweepOne(userId: UserId, jobId: JobId, quietSince: string) {
  return withUserTx(userId, "user_clock", (tx) =>
    dispatch(tx, "job.move", { commandId: deriveCommandId({ kind: "quiet_sweep", jobId, quietSince }), input: { jobId, entry: { to: "not_now" } } }, { kind: "system", userId, job: "quiet_sweep" }),
  );
}

// 5. W2.8 "Undo changes" on a run that tailored a copy (paper.duplicate + job.linkCv + suggestions).
export async function undoTailoringRun(userId: UserId, runId: RunId) {
  const report = await undoRun(userId, runId, { kind: "person", userId });
  return report.skipped.length === 0 ? "Undone" : `${report.skipped.length} change(s) were edited since and kept`;
}

// Type-level checks that the client is really typed from the registry (these must fail to compile):
export function misuse(jobId: JobId) {
  // @ts-expect-error "quiet" is derived from the system actor; nobody can state it
  void commands.send("job.move", { jobId, entry: { to: "not_now", why: "quiet" } });
  // @ts-expect-error "saved" is not a stage (old issue #437)
  void commands.send("job.move", { jobId, entry: { to: "saved" } });
  // @ts-expect-error commandId is an envelope field, not input: the Coach's tool schema never contains it
  void commands.send("job.delete", { jobId, commandId: "x" });
  // @ts-expect-error unknown command
  void commands.send("job.archive", { jobId });
}
