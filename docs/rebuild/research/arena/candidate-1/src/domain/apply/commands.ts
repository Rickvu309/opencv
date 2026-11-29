import { z } from "zod";
import { defineCommand } from "../change/index.ts";
import { JobId, PaperId, StepRowId } from "../ids.ts";
import { type Job, JobDraft, StageEntry, jobAggregate } from "./job.ts";

/*
 * In the repo each command is its own file under domain/apply/commands/. They are shown in one
 * file here to keep the sketch readable. APPLY_COMMANDS at the bottom is the module's one list;
 * the registry spreads it, so adding a command touches its file and this array only.
 */

export const jobMove = defineCommand({
  name: "job.move",
  aggregate: jobAggregate,
  input: z.object({ jobId: JobId, entry: StageEntry }),
  locate: (input) => [input.jobId],
  coach: {
    tool: "derive",
    describe: "Move a job to another stage of the Apply board.",
    policy: (input) => (input.entry.to === "applied" || input.entry.to === "closed" ? "confirm" : "auto"),
  },
  run(slice, input, ctx) {
    // TODO: const job = slice.get(input.jobId) ?? return err({ code: "not_found" })
    //       const r = reduceMove(job, input.entry, ctx.actor, ctx.clock, ctx.ids)
    //       return r.ok ? ok({ next: new Map([[job.id, r.value.job]]), effects: r.value.effects }) : r
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

/**
 * One command for one or many jobs. W2.6's "added 10" is one receipt, so one Undo retires all ten.
 * Duplicate canonical keys refuse the whole batch with `duplicate` naming the existing card.
 */
export const jobAdd = defineCommand({
  name: "job.add",
  aggregate: jobAggregate,
  input: z.object({ jobs: z.array(JobDraft).min(1).max(20) }),
  locate: () => [],
  coach: {
    tool: "derive",
    describe: "Add one or more jobs to the Maybe? column. Never invent a deadline that the post does not state.",
    // W2.6 draws "added 10" as already done; the plan says confirm. Open question in rationale.
    policy: () => "confirm",
  },
  run(slice, input, ctx) {
    // TODO: for each draft: id = ctx.ids.next<JobId>(), number "pending" (server assigns on insert),
    //       stage "maybe", seed Maybe? steps with ctx.ids.next<StepRowId>(), canonicalKey from url.
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

export const jobEdit = defineCommand({
  name: "job.edit",
  aggregate: jobAggregate,
  input: z.object({
    jobId: JobId,
    patch: z.object({ role: z.string().nullable(), company: z.string().nullable(), deadline: z.iso.date().nullable(), note: z.string().nullable() }),
  }),
  locate: (input) => [input.jobId],
  coach: {
    tool: "derive",
    describe: "Edit a job's role, company, deadline or note. Null leaves a field unchanged.",
    policy: ({ patch }) => (patch.role !== null || patch.company !== null || patch.deadline !== null ? "confirm" : "auto"),
  },
  run(slice, input, ctx) {
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

export const stepToggle = defineCommand({
  name: "step.toggle",
  aggregate: jobAggregate,
  input: z.object({ jobId: JobId, stepId: StepRowId, done: z.boolean() }),
  locate: (input) => [input.jobId],
  coach: { tool: "derive", describe: "Tick or untick a step on a job.", policy: () => "auto" },
  run(slice, input, ctx) {
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

export const jobLinkCv = defineCommand({
  name: "job.linkCv",
  aggregate: jobAggregate,
  input: z.object({ jobId: JobId, paperId: PaperId.nullable() }),
  locate: (input) => [input.jobId],
  coach: { tool: "derive", describe: "Link a Paper to a job as the CV for it, or unlink with null.", policy: () => "auto" },
  run(slice, input, ctx) {
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

/** Soft delete. The Coach never gets this tool; there is no undo toast (W5.14). */
export const jobDelete = defineCommand({
  name: "job.delete",
  aggregate: jobAggregate,
  input: z.object({ jobId: JobId }),
  locate: (input) => [input.jobId],
  coach: { tool: "never" },
  run(slice, input, ctx) {
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

export const APPLY_COMMANDS = [jobMove, jobAdd, jobEdit, stepToggle, jobLinkCv, jobDelete] as const;
export type ApplyCommand = (typeof APPLY_COMMANDS)[number];
export type { Job };
