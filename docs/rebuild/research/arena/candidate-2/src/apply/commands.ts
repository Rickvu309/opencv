/**
 * Apply's contribution to the global registry. Each command = contract + Coach exposure + pure apply.
 * There is no Apply-specific receipt, undo, idempotency or dispatch code anywhere.
 */
import { z } from "zod";
import { commandMap, defineCommand, defineQuery, type Applied, type ApplyCtx, type Facts, type FieldWrite, type Write } from "../core/command";
import { JobId, PaperId } from "../core/ids";
import { LocalDate } from "../core/time";
import type { Job, BoardSnapshot } from "./job";
import { SWEEP_AFTER_QUIET_DAYS } from "./order";
import { QUIET_STAGES, STAGES, StageEntry, type StageId } from "./stages";
import { planSweep } from "./sweep";

const jobRow = (id: JobId) => ({ table: "jobs", id } as const);
const set = (job: Job, field: string, value: FieldWrite["value"]): FieldWrite => ({ kind: "field", row: jobRow(job.id), field, value });

// ---------- job.move ----------
const MoveInput = z.object({ jobId: JobId, entry: StageEntry });

/**
 * Pure. Same function the browser runs for its optimistic update.
 * Moves are absolute (`entry.to`), so a replay converges even without the idempotency table.
 */
export function reduceMove(job: Job, entry: z.infer<typeof StageEntry>, ctx: ApplyCtx, facts: Facts): Applied<{ readonly stage: StageId }> {
  const writes: Write[] = [
    set(job, "stage", entry.to),
    set(job, "stage_entered_at", ctx.now),
  ];
  switch (entry.to) {
    case "not_now": writes.push(set(job, "not_now", { since: ctx.today, why: entry.why })); break;
    case "applied": {
      const snap = entry.sentPaperId ? facts.paperSnapshots[entry.sentPaperId] : undefined;
      if (entry.sentPaperId && !snap) return { ok: false, refusal: { code: "not_found", message: "That CV is gone." } };
      // TODO: application = { appliedOn, sent: { paperId, snapshotId: snap, ... }, followUpOn: addDays(appliedOn, 7) }
      break;
    }
    case "closed": writes.push(set(job, "closure", { closedOn: ctx.today, reason: entry.reason })); break;
    case "maybe": case "interview": case "offer": break;
  }
  // TODO: seed STAGES[entry.to].seeds once (skip when job.steps already has seededFor === entry.to), as CreateWrites on job_steps.
  // TODO: Applied also ticks the "Send the application" step; the plan never says which seed (D-11).
  void STAGES;
  return { ok: true, result: { stage: entry.to }, writes };
}

export const jobMove = defineCommand({
  name: "job.move",
  input: MoveInput,
  coach: {
    describe: "Move a job to another stage. Applied and Closed need the person's approval.",
    policy: (i) => (i.entry.to === "applied" || i.entry.to === "closed" ? "confirm" : "auto"),
  },
  bumps: ["board"],
  lock: (i) => [jobRow(i.jobId)],
  prepare: (i) => (i.entry.to === "applied" && i.entry.sentPaperId ? [{ fact: "paper.snapshot", paperId: i.entry.sentPaperId }] : []),
  volatile: ["version", "last_activity_at"],
  apply: (job: Job, i, ctx, facts) => reduceMove(job, i.entry, ctx, facts),
});

// ---------- job.add / job.addMany ----------
const NewJob = z.object({
  role: z.string().trim().min(1),
  company: z.string().trim().min(1),
  deadline: LocalDate.nullable(),
  sourceUrl: z.url().nullable(),
  postText: z.string().max(60_000).nullable(),
});
export type NewJob = z.infer<typeof NewJob>;

export const jobAddMany = defineCommand({
  name: "job.addMany",
  /** One receipt however many rows, so "Undo" removes all 10 (W2.6). A single add is addMany([x]). One way to do it. */
  input: z.object({ jobs: z.array(NewJob).min(1).max(25) }),
  coach: { policy: "confirm", describe: "Add jobs to the board in Maybe?." },
  bumps: ["board"],
  lock: () => [],
  apply: (_s: null, _i, _ctx) => {
    // TODO: canonicalKey per job; duplicates refused as {code:"duplicate", detail:{existing: JobId}} for the WHOLE batch
    //       (partial adds make one receipt lie about its contents).
    // TODO: per job: CreateWrite{ row: jobs/ctx.ids.next(), undo:"tombstone", columns: {...stage:"maybe"} } + seeded steps.
    throw new Error("not implemented");
  },
});

// ---------- job.edit ----------
export const jobEdit = defineCommand({
  name: "job.edit",
  input: z.object({
    jobId: JobId,
    patch: z.object({ role: z.string().min(1), company: z.string().min(1), deadline: LocalDate.nullable(), note: z.string() }).partial(),
  }),
  coach: { policy: (i) => ("role" in i.patch || "company" in i.patch || "deadline" in i.patch ? "confirm" : "auto"), describe: "Edit a job's role, company, deadline or note." },
  bumps: ["board"],
  lock: (i) => [jobRow(i.jobId)],
  volatile: ["version", "last_activity_at"],
  apply: (_job: Job, _i, _ctx) => {
    throw new Error("not implemented"); // TODO: one FieldWrite per present key; NFC via core text util at the zod boundary
  },
});

// ---------- job.linkCv ----------
export const jobLinkCv = defineCommand({
  name: "job.linkCv",
  input: z.object({ jobId: JobId, paperId: PaperId.nullable() }),
  coach: { policy: "auto", describe: "Link a Paper to a job as its CV, or unlink with null." },
  bumps: ["board"],
  lock: (i) => [jobRow(i.jobId)],
  volatile: ["version", "last_activity_at"],
  apply: (job: Job, i) => ({ ok: true, result: null, writes: [set(job, "cv_paper_id", i.paperId)] }),
});

// ---------- job.delete (person only) ----------
export const jobDelete = defineCommand({
  name: "job.delete",
  input: z.object({ jobId: JobId }),
  coach: "never",
  bumps: ["board"],
  lock: (i) => [jobRow(i.jobId)],
  apply: (job: Job) => ({ ok: true, result: null, writes: [{ kind: "tombstone", row: jobRow(job.id) }] }),
});

// ---------- job.sweepQuiet (system) ----------
/**
 * The sweep is a command, not a side effect of a read. The HTTP shell calls it, then the pure query.
 * Its commandId is `sweepCommandId(userId, today)`, so the idempotency table makes it run once per user per local day
 * even with two replicas and three tabs racing. Moves it makes are ordinary effects: undoable, listed in the W5.19 banner.
 */
export const jobSweepQuiet = defineCommand({
  name: "job.sweepQuiet",
  input: z.object({}),
  coach: "never",
  bumps: ["board"],
  lock: () => [{ scan: "board" }],
  volatile: ["version"], // last_activity_at deliberately NOT touched by the system
  apply: (jobs: readonly Job[], _i, ctx): Applied<{ moved: number }> => {
    const moves = planSweep(jobs, ctx.today);
    const writes: Write[] = moves.flatMap((j) => [
      set(j, "stage", "not_now"), set(j, "stage_entered_at", ctx.now), set(j, "not_now", { since: ctx.today, why: "quiet" }),
    ]);
    return { ok: true, result: { moved: moves.length }, writes };
  },
});
void QUIET_STAGES; void SWEEP_AFTER_QUIET_DAYS;

// ---------- queries (Coach read tools are generated from these) ----------
export const boardRead = defineQuery({
  name: "board.read",
  input: z.object({}),
  coach: { policy: "auto", describe: "Read the person's board: every job with stage, deadline and CV." },
  run: async (): Promise<BoardSnapshot> => { throw new Error("not implemented"); },
});
export const jobRead = defineQuery({
  name: "job.read",
  input: z.object({ jobId: JobId }),
  coach: { policy: "auto", describe: "Read one job with steps, note, interviews and offer." },
  run: async (): Promise<Job> => { throw new Error("not implemented"); },
});

export const applyCommands = commandMap(jobMove, jobAddMany, jobEdit, jobLinkCv, jobDelete, jobSweepQuiet, boardRead, jobRead);
// Same pattern, not sketched: job.setInterview, job.setOffer, job.setClosure, step.add|toggle|remove, job.capture (query; spends ledger purpose "capture").
