/**
 * USAGE 1: declare, dispatch, receipt, undo, Coach tools. Written before the types; the types were derived to make this compile.
 *
 * README
 *   - To change user data you declare ONE command in your context and add it to its `commandMap(...)`. Nothing else.
 *   - You call it with `dispatcher.run(name, input, { commandId, actor })`. Same call from a click, the Coach, the sweep.
 *   - You get `{ result, receiptId, boardVersion }` or a typed `refusal`. `receiptId` goes to `receipt.undo`.
 *   - The Coach sees a command as a tool iff it says `coach: {...}`. You never edit a tools list.
 */
import { CommandId, JobId, ReceiptId } from "../core/ids";
import { COACH_TOOLS, type Dispatcher, type ResultOf } from "../registry";

declare const dispatcher: Dispatcher;
declare const jobId: JobId;

// call site 1: a person closes a job; the toast offers Undo
export async function closeWithUndo(): Promise<ReceiptId | null> {
  const moved = await dispatcher.run(
    "job.move",
    { jobId, entry: { to: "closed", reason: "not_selected" } },
    { commandId: CommandId.parse("cmd-2026-11-29-0001"), actor: { kind: "person" } },
  );
  if (!moved.ok) return null;                       // refusal: moved.refusal.code is a closed union
  const stage: "applied" | "closed" | "interview" | "maybe" | "not_now" | "offer" = moved.result.stage; // typed result
  void stage;
  return moved.receiptId;                           // ReceiptId | null (null only for journal:"none" commands)
}

export async function undo(id: ReceiptId) {
  // the same command undoes an Apply field move, a Paper suggestion, or a created row
  return dispatcher.run("receipt.undo", { receiptId: id }, { commandId: CommandId.parse(`undo-${id}`), actor: { kind: "person" } });
}

// call site 2: type errors the registry buys us
export async function misuse() {
  // @ts-expect-error "saved" is not a stage; the stage table is the only vocabulary
  await dispatcher.run("job.move", { jobId, entry: { to: "saved" } }, { commandId: CommandId.parse("x-12345678"), actor: { kind: "person" } });
  // @ts-expect-error Applied requires appliedOn and sentPaperId
  await dispatcher.run("job.move", { jobId, entry: { to: "applied" } }, { commandId: CommandId.parse("x-12345678"), actor: { kind: "person" } });
  // @ts-expect-error no such command
  await dispatcher.run("job.nuke", {}, { commandId: CommandId.parse("x-12345678"), actor: { kind: "person" } });
}

// call site 3: the Coach's tools are derived; commandId is never in a tool schema
export const toolNames: readonly string[] = COACH_TOOLS.map((t) => t.name);
// Actual output (smoke-run): job_move, job_addMany, job_edit, job_linkCv, board_read, job_read, replace_text, insert_block, delete_block,
//   move_block, set_entry_field, paper_setDesign, duplicate_paper, check_fit, receipt_undo.
// Absent by policy: job_delete, job_sweepQuiet, paper_keep, paper_rename, paper_delete, chat_send, proposal_resolve, prefs_set, waitlist_join.
export const _resultTypeCheck: ResultOf<"job.sweepQuiet"> = { moved: 0 };
