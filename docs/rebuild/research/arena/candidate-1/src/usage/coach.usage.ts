/*
 * USAGE: sending to the Coach, tailing a run, the usage meter.
 */
import { type Budget, type RunView, type SendOutcome, budget, foldRun, quotaWeek } from "../domain/coach/index.ts";
import type { ChatId, RunId, UserId } from "../domain/ids.ts";
import type { Instant } from "../domain/time.ts";
import type { QuotaZone } from "../domain/coach/index.ts";
import { sendMessage, stopRun, tailRun } from "../server/coach/run.ts";

// 1. Composer submit (W2.1, W4.11). Capped creates no run; queued means "Add to the request".
export async function submit(userId: UserId, chatId: ChatId, text: string): Promise<string> {
  const outcome: SendOutcome = await sendMessage(userId, chatId, text, []);
  switch (outcome.kind) {
    case "started": return `tail ${outcome.runId}`;
    case "queued": return "queued behind the current run";
    case "capped": return `Coach is back ${outcome.resetsAt}`;
  }
}

// 2. Tail a run from the last seen seq (reload, second device): fold is idempotent per seq.
export async function follow(userId: UserId, runId: RunId, from: RunView, signal: AbortSignal): Promise<RunView> {
  let view = from;
  for await (const event of tailRun(userId, runId, view.lastSeq, signal)) view = foldRun(view, event);
  return view;
}

// 3. The W4.14 / W6.2 meter, from the ledger total.
export function meter(spentMicros: number, now: Instant, zone: QuotaZone): Budget {
  return budget(spentMicros, "free", quotaWeek(now, zone));
}

export const stop = (userId: UserId, runId: RunId) => stopRun(userId, runId);
