import { isDeepStrictEqual } from "node:util"
import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm"
import type { Node, Schema } from "prosemirror-model"
import {
  AddMarkStep,
  AddNodeMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
  Step,
} from "prosemirror-transform"
import { z } from "zod"
import type { UserId } from "../../domain/ids.ts"
import type { PaperId } from "../../domain/paper/ids.ts"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import { CHANGE_MARKS, parsePaperDoc, schemaFor } from "../../domain/paper/schema.ts"
import { type Result, err, ok } from "../../domain/result.ts"
import { isNfc } from "../../domain/text.ts"
import type { Db } from "../db/client.ts"
import { paperSteps, papers } from "../db/schema/paper.ts"
import { saveRecoverySnapshot, snapshotIfDue } from "./snapshot.ts"

/** `version` and `seq` are int4 columns. */
const INT4_MAX = 2_147_483_647
const Int4 = z.number().int().nonnegative().max(INT4_MAX)

/** What a tab posts every 300 to 500 ms: its confirmed version and the steps it made since. */
export const StepBatch = z.strictObject({
  version: Int4,
  clientId: z.string().min(1).max(64),
  steps: z
    .array(z.strictObject({ seq: Int4, step: z.unknown() }))
    .min(1)
    .max(1000)
    .refine((steps) => new Set(steps.map((s) => s.seq)).size === steps.length, {
      message: "Each step needs its own seq.",
    }),
  /** The tab's whole text, kept as a recovery snapshot if the answer is `gap`. */
  doc: z.unknown().optional(),
})
export type StepBatch = z.infer<typeof StepBatch>

export type StoredStep = {
  readonly version: number
  readonly clientId: string
  readonly seq: number
  readonly step: unknown
}

export type StepRefusal = "not_nfc" | "refused"

export type AppendAnswer =
  | { readonly status: "accepted"; readonly version: number }
  | { readonly status: "behind"; readonly version: number; readonly steps: StoredStep[] }
  | { readonly status: "gap"; readonly version: number; readonly recovered: boolean }
  | {
      readonly status: "refused"
      readonly version: number
      readonly code: StepRefusal
      readonly index: number
    }

export type StepsSince =
  | { readonly status: "steps"; readonly version: number; readonly steps: StoredStep[] }
  | { readonly status: "gap"; readonly version: number }

type Missing = { readonly ahead: true } | { readonly gap: true } | { readonly steps: StoredStep[] }

/** Steps after `since`, or a gap when some were dropped under a snapshot. */
async function stepsAfter(
  db: Db,
  paperId: string,
  since: number,
  current: number,
): Promise<Missing> {
  if (since > current) return { ahead: true }
  const steps = await db
    .select({
      version: paperSteps.version,
      clientId: paperSteps.clientId,
      seq: paperSteps.seq,
      step: paperSteps.step,
    })
    .from(paperSteps)
    .where(and(eq(paperSteps.paperId, paperId), gt(paperSteps.version, since)))
    .orderBy(asc(paperSteps.version))
  return steps.length === current - since ? { steps } : { gap: true }
}

export async function readSteps(
  db: Db,
  userId: UserId,
  paperId: PaperId,
  since: number,
): Promise<Result<StepsSince, "not_found" | "ahead">> {
  const [paper] = await db
    .select({ docVersion: papers.docVersion })
    .from(papers)
    .where(and(eq(papers.id, paperId), eq(papers.userId, userId), isNull(papers.deletedAt)))
  if (!paper) return err("not_found")
  const missing = await stepsAfter(db, paperId, since, paper.docVersion)
  if ("ahead" in missing) return err("ahead")
  if ("gap" in missing) return ok({ status: "gap", version: paper.docVersion })
  return ok({ status: "steps", version: paper.docVersion, steps: missing.steps })
}

/**
 * The only writer of Paper text. Inside one transaction that locks the Paper row it applies
 * each step to the stored document and appends it, or appends nothing. A stale version
 * answers `behind` with the missing steps, which is also how a replayed batch comes back:
 * the server already moved past the version it was sent at.
 */
export async function appendSteps(
  db: Db,
  userId: UserId,
  paperId: PaperId,
  batch: StepBatch,
  now: Date,
): Promise<Result<AppendAnswer, "not_found" | "ahead" | "seq_reused">> {
  return db.transaction(async (tx) => {
    const [paper] = await tx
      .select({
        id: papers.id,
        kind: papers.kind,
        doc: papers.doc,
        docVersion: papers.docVersion,
        createdAt: papers.createdAt,
      })
      .from(papers)
      .where(and(eq(papers.id, paperId), eq(papers.userId, userId), isNull(papers.deletedAt)))
      .for("update")
    if (!paper) return err("not_found")
    const current = paper.docVersion

    const retry = await matchRetry(tx, paperId, batch)
    if (retry === "differs") return err("seq_reused")
    if (retry === "same")
      return ok({ status: "accepted", version: batch.version + batch.steps.length })

    if (batch.version !== current) {
      const missing = await stepsAfter(tx, paperId, batch.version, current)
      if ("ahead" in missing) return err("ahead")
      if ("steps" in missing)
        return ok({ status: "behind", version: current, steps: missing.steps })
      const recovery = batch.doc === undefined ? null : parsePaperDoc(paper.kind, batch.doc)
      if (recovery?.ok) {
        const doc = recovery.value.toJSON() as PaperDocJson
        await saveRecoverySnapshot(tx, { id: paper.id, userId, docVersion: current }, doc, now)
      }
      return ok({ status: "gap", version: current, recovered: recovery?.ok ?? false })
    }

    const schema = schemaFor(paper.kind)
    let doc = schema.nodeFromJSON(paper.doc)
    for (const [index, { step: json }] of batch.steps.entries()) {
      const applied = applyStep(doc, schema, json)
      if (!applied.ok)
        return ok({ status: "refused", version: current, code: applied.error, index })
      doc = applied.value
    }

    const version = current + batch.steps.length
    const docJson = doc.toJSON() as PaperDocJson
    await tx.insert(paperSteps).values(
      batch.steps.map((s, i) => ({
        paperId,
        version: current + i + 1,
        clientId: batch.clientId,
        seq: s.seq,
        step: s.step,
        createdAt: now,
      })),
    )
    await tx
      .update(papers)
      .set({ doc: docJson, docVersion: version, updatedAt: now })
      .where(eq(papers.id, paperId))
    await snapshotIfDue(
      tx,
      { id: paper.id, userId, createdAt: paper.createdAt, doc: docJson, docVersion: version },
      now,
    )
    return ok({ status: "accepted", version })
  })
}

/**
 * A batch whose `(clientId, seq)` pairs are already stored is a retry. It matches when every
 * step was stored at the version the batch put it at, with the same JSON, so the first answer
 * can be given again. Any other reuse is a different batch under used seqs.
 */
async function matchRetry(
  db: Db,
  paperId: string,
  batch: StepBatch,
): Promise<"new" | "same" | "differs"> {
  const rows = await db
    .select({ version: paperSteps.version, seq: paperSteps.seq, step: paperSteps.step })
    .from(paperSteps)
    .where(
      and(
        eq(paperSteps.paperId, paperId),
        eq(paperSteps.clientId, batch.clientId),
        inArray(
          paperSteps.seq,
          batch.steps.map((s) => s.seq),
        ),
      ),
    )
  if (rows.length === 0) return "new"
  if (rows.length !== batch.steps.length) return "differs"
  const bySeq = new Map(rows.map((r) => [r.seq, r]))
  const same = batch.steps.every((s, i) => {
    const row = bySeq.get(s.seq)
    return row?.version === batch.version + i + 1 && isDeepStrictEqual(row.step, s.step)
  })
  return same ? "same" : "differs"
}

function applyStep(doc: Node, schema: Schema, json: unknown): Result<Node, StepRefusal> {
  let step: Step
  try {
    step = Step.fromJSON(schema, json)
  } catch {
    return err("refused")
  }
  if (addsChangeMark(step)) return err("refused")
  if (!insertsOnlyNfc(step)) return err("not_nfc")
  try {
    const next = step.apply(doc).doc
    next?.check()
    return next ? ok(next) : err("refused")
  } catch {
    return err("refused")
  }
}

const isChangeMark = (name: string) => (CHANGE_MARKS as readonly string[]).includes(name)

/** Only the server writes Coach change marks, so a tab that adds one is refused. */
function addsChangeMark(step: Step): boolean {
  if (step instanceof AddMarkStep || step instanceof AddNodeMarkStep) {
    return isChangeMark(step.mark.type.name)
  }
  if (step instanceof ReplaceStep || step instanceof ReplaceAroundStep) {
    let found = false
    step.slice.content.descendants((node) => {
      if (node.marks.some((m) => isChangeMark(m.type.name))) found = true
      return !found
    })
    return found
  }
  return false
}

/** The server never rewrites a step, since a rewritten step would desync every open tab. */
function insertsOnlyNfc(step: Step): boolean {
  if (!(step instanceof ReplaceStep || step instanceof ReplaceAroundStep)) return true
  let nfc = true
  step.slice.content.descendants((node) => {
    if (node.isText && !isNfc(node.text ?? "")) nfc = false
    return nfc
  })
  return nfc
}
