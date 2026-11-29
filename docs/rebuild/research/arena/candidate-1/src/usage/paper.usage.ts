/*
 * USAGE: Paper editing, Coach suggestions, resolution and fit.
 */
import type { Step } from "prosemirror-transform";
import type { EditorView } from "prosemirror-view";
import type { PaperId, RunId, UserId } from "../domain/ids.ts";
import { type FitHint, type FitVerdict } from "../domain/paper/index.ts";
import { resolveSuggestions } from "../server/paper/coach-ops.ts";
import { appendClientSteps } from "../server/paper/steplog.ts";
import { awaitVerdict } from "../server/paper/verdict.ts";
import { createIncomingGate } from "../web/paper/incoming-gate.ts";

// 1. Editor mount: every remote step goes through the gate, so a Telex word or a Unikey backspace burst is never interrupted.
export function mountCollab(view: EditorView, stream: AsyncIterable<{ readonly steps: readonly Step[]; readonly clientIds: readonly string[] }>) {
  const gate = createIncomingGate(view);
  void (async () => {
    for await (const batch of stream) gate.offer(batch.steps, batch.clientIds);
  })();
  return gate;
}

// 2. Server, POST /api/paper/:id/steps from the tab's 300 to 500 ms flush.
export async function onStepPost(userId: UserId, paperId: PaperId, body: { readonly baseVersion: number; readonly clientId: string; readonly steps: readonly unknown[] }) {
  const r = await appendClientSteps(userId, paperId, body);
  switch (r.kind) {
    case "accepted": return { status: 200, version: r.version };
    case "behind": return { status: 409, since: r.since }; // client rebases with prosemirror-collab and retries
    case "gap": return { status: 410 }; // client saves a recovery snapshot, then reloads
    case "refused": return { status: r.reason === "not_found" ? 404 : 400 };
  }
}

// 3. The run card's "Undo changes" for one Paper, also used when the Paper is closed (W2.8 on /coach).
export async function undoRunOnPaper(userId: UserId, paperId: PaperId, runId: RunId) {
  return resolveSuggestions(userId, paperId, { runId }, "revert");
}

// 4. Fit meter: a hint until the verdict for the same version arrives. The types keep them apart.
export function fitLabel(hint: FitHint, verdict: FitVerdict | null): FitHint["status"] {
  return verdict && verdict.version === hint.version ? verdict.status : hint.status;
}

// 5. Download: never prints an unjudged version.
export async function beforeDownload(paperId: PaperId, version: number) {
  const v = await awaitVerdict(paperId, version, 10_000);
  return "source" in v ? v : null; // null -> "Checking the fit..." then retry
}
