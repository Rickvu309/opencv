/** CALLER'S VIEW, Coach: send, tail, stop, answer, undo a run that touched two contexts, read quota. */
import type { ActorOf, Ctx } from "../kernel/ctx"
import type { ChatId, CommandId, RunId } from "../kernel/ids"
import type { CoachModule } from "../coach"

type PersonCtx = Ctx<ActorOf<"person">>

export async function send(coach: CoachModule, ctx: PersonCtx, chat: ChatId, key: CommandId) {
  const session = coach.open(ctx)
  const r = await session.send(key, { chatId: chat, text: "Tailor my CV for the Lumiere intern role." })
  if (!r.ok) return r.refusal.code === "capped" ? { composer: "Coach is back Monday" } : { error: r.refusal.message }
  return { runId: r.runId }
}

/** SSE adapter body: replay after Last-Event-ID, then tail. The caller sees envelopes, never rows. */
export async function* sse(coach: CoachModule, ctx: PersonCtx, runId: RunId, lastEventId: number | null) {
  for await (const env of coach.open(ctx).events(runId, lastEventId)) yield `id: ${env.seq}\ndata: ${JSON.stringify(env.event)}\n\n`
}

/** One "Undo changes" for a run that edited a Paper and moved a job. Fan-out, not a transaction. */
export async function undoChanges(coach: CoachModule, ctx: PersonCtx, runId: RunId) {
  const reports = await coach.open(ctx).undoRun(runId)
  return reports.map((r) => `${r.context}: ${r.undone} undone, ${r.skipped.length} skipped`)
}

export async function usageRing(coach: CoachModule, ctx: PersonCtx) {
  const q = await coach.open(ctx).quota()
  return `${q.percent}% used, back ${q.resetsAt}`
}
