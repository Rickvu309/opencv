import { and, eq, isNull } from "drizzle-orm"
import { type UserId, deriveCommandId } from "../../domain/ids.ts"
import type { Refusal } from "../../domain/result.ts"
import { type Clock, clockAt, systemClock } from "../../domain/time.ts"
import { zoneOf } from "../apply/sweep.ts"
import type { Db } from "../db/client.ts"
import { jobs } from "../db/schema/apply.ts"
import { dispatch } from "../registry/dispatch.ts"
import { usageFor } from "./ledger.ts"
import { type CoachDeps, type SendResult, sendMessage } from "./run.ts"

export type TailorInput = {
  readonly messageId: string
  readonly chatId: string
  readonly jobId: string
  readonly paperId: string
}

export type TailorResult =
  | (Extract<SendResult, { kind: "started" | "queued" }> & {
      readonly chatId: string
      readonly paperId: string
    })
  | Extract<SendResult, { kind: "limit_reached" | "not_found" }>
  | { readonly kind: "refused"; readonly refusal: Refusal }

/** Now, in the person's own zone, for writes the Coach screens send. */
export const personClock = async (db: Db, userId: UserId): Promise<Clock> =>
  clockAt(systemClock().now, await zoneOf(db, userId))

/**
 * W5.15 "Tailor a copy with Coach": the person's CV is duplicated, the copy is linked to the
 * job, and a chat about the job opens on the copy. The original is never edited. Every write
 * takes its id from the message, so a retried click makes one copy.
 */
export async function tailorForJob(
  deps: CoachDeps,
  userId: UserId,
  input: TailorInput,
): Promise<TailorResult> {
  const clock = await personClock(deps.db, userId)
  const usage = await usageFor(deps.db, userId, clock.now)
  if (usage.reached) return { kind: "limit_reached", resetsAt: usage.resetsAt }
  const [job] = await deps.db
    .select({ number: jobs.number, role: jobs.role, company: jobs.company })
    .from(jobs)
    .where(and(eq(jobs.id, input.jobId), eq(jobs.userId, userId), isNull(jobs.deletedAt)))
  if (!job) return { kind: "not_found" }

  const person = { kind: "person", userId } as const
  const cause = { userId, messageId: input.messageId }
  const copied = await dispatch(
    deps.db,
    "paper.duplicate",
    {
      commandId: deriveCommandId({ kind: "tailor_copy", ...cause }),
      input: { paperId: input.paperId },
    },
    person,
    clock,
  )
  if (!copied.ok) return { kind: "refused", refusal: copied.error }
  const { paperId } = copied.value.response.result as { paperId: string }
  const linked = await dispatch(
    deps.db,
    "job.linkCv",
    {
      commandId: deriveCommandId({ kind: "tailor_link", ...cause }),
      input: { jobId: input.jobId, paperId },
    },
    person,
    clock,
  )
  if (!linked.ok) return { kind: "refused", refusal: linked.error }

  const what = [job.role, job.company && `at ${job.company}`].filter(Boolean).join(" ")
  const sent = await sendMessage(deps, userId, input.chatId, {
    messageId: input.messageId,
    text: `Tailor this copy for the ${what} job.`,
    fileIds: [],
    context: { paperId, jobNumbers: [job.number] },
  })
  if (sent.kind === "started" || sent.kind === "queued") {
    return { ...sent, chatId: input.chatId, paperId }
  }
  return sent
}
