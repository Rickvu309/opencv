import { and, eq, inArray } from "drizzle-orm"
import type { AnyCommand, Expectation } from "../../domain/change/index.ts"
import {
  type RunId,
  type ToolUseId,
  type UserId,
  deriveCommandId,
  uuidV5,
} from "../../domain/ids.ts"
import type { Refusal } from "../../domain/result.ts"
import type { Clock } from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import { type ProposalStatus, StepCopy } from "../../domain/coach/events.ts"
import { coachProposals } from "../db/schema/coach.ts"
import { userRead, withUserTx } from "../db/user-tx.ts"
import { dispatchInTx } from "../registry/dispatch.ts"
import { repositoryFor } from "../registry/repositories.ts"

export type ProposalCause = {
  readonly userId: UserId
  readonly runId: RunId
  readonly toolUseId: ToolUseId
}

/** The Proposal a `confirm` tool call makes. A replayed call finds the same one. */
export const proposalIdFor = (cause: ProposalCause) =>
  uuidV5(`proposal:${deriveCommandId({ kind: "coach_tool", ...cause })}`)

/**
 * Stores a `confirm` call with the versions of the rows it would change, so Approve applies it
 * only to the rows the Coach saw. Null when a row is not the person's or is gone.
 */
export async function propose(
  db: Db,
  cause: ProposalCause,
  command: AnyCommand,
  input: unknown,
): Promise<{ readonly proposalId: string; readonly copy: StepCopy } | null> {
  const exposure = command.coach
  if (exposure.tool === "never") return null
  const ids = command.locate(input)
  const rows = await repositoryFor(command.aggregate.name).load(userRead(db, cause.userId), ids)
  const expect: Expectation[] = []
  for (const id of ids) {
    const row = rows.get(id)
    if (!row || row.deletedAt) return null
    expect.push({ id, version: row.version })
  }
  const proposalId = proposalIdFor(cause)
  await db
    .insert(coachProposals)
    .values({
      id: proposalId,
      ...cause,
      command: command.name,
      input: input as object,
      expect,
      // The words are the browser's; the row keeps what the card says as data.
      summary: JSON.stringify(
        exposure.propose?.(input, rows) ?? {
          kind: "working",
          tool: command.name.replaceAll(".", "_"),
        },
      ),
    })
    .onConflictDoNothing()
  const [stored] = await db
    .select({ summary: coachProposals.summary })
    .from(coachProposals)
    .where(eq(coachProposals.id, proposalId))
  return stored ? { proposalId, copy: StepCopy.parse(JSON.parse(stored.summary)) } : null
}

export type Decided = { readonly status: ProposalStatus; readonly refusal?: Refusal }

/** A refusal that means the rows moved on since the Coach read them. */
const STALE = new Set<Refusal["code"]>(["out_of_date", "not_found", "changed_since"])

/**
 * Approve or Deny. Approve dispatches the stored input with the stored versions as `expect`,
 * as the Coach's run, so "Undo changes" on the run reverts it. Deciding again returns the
 * first decision, and a Proposal whose run was undone stays `expired`. Null when the person
 * has no such Proposal.
 */
export async function decideProposal(
  db: Db,
  userId: UserId,
  proposalId: string,
  decision: "approve" | "deny",
  clock: Clock,
): Promise<Decided | null> {
  const commandId = deriveCommandId({ kind: "proposal", userId, proposalId })
  return withUserTx(db, userId, commandId, async (tx) => {
    const [proposal] = await tx.db
      .select()
      .from(coachProposals)
      .where(and(eq(coachProposals.id, proposalId), eq(coachProposals.userId, userId)))
      .for("update")
    if (!proposal) return null
    if (proposal.status !== "open") return { status: proposal.status }
    const close = async (status: ProposalStatus) => {
      await tx.db.update(coachProposals).set({ status }).where(eq(coachProposals.id, proposalId))
    }
    if (decision === "deny") {
      await close("denied")
      return { status: "denied" }
    }
    const res = await dispatchInTx(
      tx,
      proposal.command,
      { commandId, input: proposal.input, expect: proposal.expect },
      {
        kind: "coach",
        userId,
        runId: proposal.runId as RunId,
        toolUseId: proposal.toolUseId as ToolUseId,
      },
      clock,
    )
    if (res.ok) {
      await close("approved")
      return { status: "approved" }
    }
    if (STALE.has(res.error.code)) {
      await close("stale")
      return { status: "stale", refusal: res.error }
    }
    return { status: "open", refusal: res.error }
  })
}

/** The status of each Proposal a chat shows, so a reloaded card shows the decision. */
export async function proposalStatuses(
  db: Db,
  userId: UserId,
  ids: readonly string[],
): Promise<Record<string, ProposalStatus>> {
  if (ids.length === 0) return {}
  const rows = await db
    .select({ id: coachProposals.id, status: coachProposals.status })
    .from(coachProposals)
    .where(and(eq(coachProposals.userId, userId), inArray(coachProposals.id, [...ids])))
  return Object.fromEntries(rows.map((r) => [r.id, r.status]))
}
