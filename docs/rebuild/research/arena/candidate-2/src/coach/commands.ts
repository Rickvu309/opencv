/** Coach-side writes that are user data: messages, answers, proposals. They go through the same registry, so they get the same idempotency and ownership checks. */
import { z } from "zod";
import { commandMap, defineCommand, type Applied } from "../core/command";
import { ChatId, RunId } from "../core/ids";

export const chatSend = defineCommand({
  name: "chat.send",
  input: z.object({
    chatId: ChatId.nullable(),
    scope: z.discriminatedUnion("kind", [z.object({ kind: z.literal("global") }), z.object({ kind: z.literal("paper"), paperId: z.uuid() }), z.object({ kind: z.literal("job"), jobId: z.uuid() })]),
    text: z.string().min(1).max(8_000),
  }),
  coach: "never",
  bumps: [],
  lock: (i) => (i.chatId ? [{ table: "chats", id: i.chatId }] : []),
  apply: (_s: null, _i, _ctx): Applied<{ readonly chatId: ChatId; readonly runId: RunId }> => {
    // TODO: CreateWrite chat (when chatId null) + message + coach_runs row (state queued). Quota is NOT checked here (admit() at run start).
    // The worker enqueue is a post-commit hook of the dispatcher (same tx via pg-boss), not a Write.
    throw new Error("not implemented");
  },
});

export const proposalResolve = defineCommand({
  name: "proposal.resolve",
  input: z.object({ proposalId: z.string(), decision: z.enum(["approve", "deny"]) }),
  coach: "never",
  bumps: [],
  lock: () => [],
  apply: (): Applied<null> => {
    // TODO: approve => dispatcher re-dispatches proposal.command as the Coach actor with the stored toolUseId (same derived commandId => idempotent)
    //       and `expect` = proposal.expect (stale => refusal out_of_date, proposal.status = "stale"). Then enqueue a resume job.
    throw new Error("not implemented");
  },
});

export const runStop = defineCommand({
  name: "run.stop",
  input: z.object({ runId: RunId }),
  coach: "never",
  bumps: [],
  lock: () => [],
  journal: "none",
  apply: (): Applied<null> => ({ ok: true, result: null, writes: [] }), // TODO: set cancel flag on the run row
});

export const coachCommands = commandMap(chatSend, proposalResolve, runStop);
