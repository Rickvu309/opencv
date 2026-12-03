import { z } from "zod"

/**
 * A Proposal's state. `stale` is an Approve refused because the job changed after the Coach read
 * it. `expired` is a Proposal closed because the person undid its run.
 */
export const PROPOSAL_STATUSES = ["open", "approved", "denied", "stale", "expired"] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

export const RUN_STATUSES = [
  "queued",
  "running",
  "awaiting",
  "done",
  "failed",
  "cancelled",
  "limit_reached",
] as const
export type RunStatus = (typeof RUN_STATUSES)[number]

export const UNFINISHED_STATUSES = [
  "queued",
  "running",
  "awaiting",
] as const satisfies readonly RunStatus[]

export function isFinished(status: RunStatus): boolean {
  return !(UNFINISHED_STATUSES as readonly RunStatus[]).includes(status)
}

/** What can happen to a run. One function decides every move, so a late or repeated signal is harmless. */
export type RunSignal = "start" | "await" | "resume" | "finish" | "fail" | "cancel" | "limit"

const NEXT: Record<RunSignal, { from: readonly RunStatus[]; to: RunStatus }> = {
  start: { from: ["queued"], to: "running" },
  await: { from: ["running"], to: "awaiting" },
  resume: { from: ["awaiting"], to: "queued" },
  finish: { from: ["running"], to: "done" },
  fail: { from: ["queued", "running", "awaiting"], to: "failed" },
  cancel: { from: ["queued", "running", "awaiting"], to: "cancelled" },
  limit: { from: ["queued", "running"], to: "limit_reached" },
}

/** The status after a signal, or the same status when the signal does not apply. */
export function transition(status: RunStatus, signal: RunSignal): RunStatus {
  const move = NEXT[signal]
  return move.from.includes(status) ? move.to : status
}

export const StepStatus = z.enum(["active", "done", "pending"])

/** A choice on a Question card (W2.9). A job choice carries what its card shows. */
export const QuestionOption = z.strictObject({
  id: z.string(),
  label: z.string(),
  eyebrow: z.string().optional(),
  detail: z.string().optional(),
  urgent: z.boolean().optional(),
})
export type QuestionOption = z.infer<typeof QuestionOption>

export const RunEvent = z.discriminatedUnion("t", [
  z.strictObject({
    t: z.literal("run_step"),
    id: z.string(),
    label: z.string(),
    detail: z.string().optional(),
    status: StepStatus,
    /** The Paper block a write tool is changing, for the editor's writing decoration (W4.11). */
    paperId: z.string().optional(),
    blockId: z.string().optional(),
  }),
  z.strictObject({ t: z.literal("text"), delta: z.string() }),
  z.strictObject({
    t: z.literal("artifact"),
    paperId: z.string(),
    title: z.string(),
    changes: z.number().int().nonnegative(),
    fits: z.boolean().nullable(),
  }),
  z.strictObject({
    t: z.literal("question"),
    id: z.string(),
    prompt: z.string(),
    options: z.array(QuestionOption),
    allowOther: z.boolean(),
  }),
  z.strictObject({ t: z.literal("answer"), questionId: z.string(), text: z.string() }),
  z.strictObject({ t: z.literal("proposal"), proposalId: z.string(), summary: z.string() }),
  z.strictObject({ t: z.literal("follow_ups"), prompts: z.array(z.string()) }),
  z.strictObject({ t: z.literal("turn_reset"), turn: z.number().int().nonnegative() }),
  z.strictObject({ t: z.literal("usage"), costMicros: z.number().int().nonnegative() }),
  z.strictObject({
    t: z.literal("done"),
    workedMs: z.number().int().nonnegative(),
    reason: z.enum(["finished", "stopped", "limit"]),
  }),
  z.strictObject({ t: z.literal("error"), message: z.string() }),
])
export type RunEvent = z.infer<typeof RunEvent>

/** How every event is stored and sent: `seq` is gapless per run, `turn` groups one model call or one tool batch. */
export type StoredEvent = {
  readonly runId: string
  readonly seq: number
  readonly turn: number
  readonly event: RunEvent
}

export type RunStep = {
  readonly id: string
  readonly label: string
  readonly detail?: string
  readonly status: z.infer<typeof StepStatus>
  readonly paperId?: string
  readonly blockId?: string
}

/** What a run shows: W2.5 while it works, W2.8 when it is done, W2.9 while it waits on a Question. */
export type RunView = {
  readonly steps: readonly RunStep[]
  readonly text: string
  readonly artifacts: readonly Extract<RunEvent, { t: "artifact" }>[]
  readonly question: Extract<RunEvent, { t: "question" }> | null
  readonly answers: readonly Extract<RunEvent, { t: "answer" }>[]
  readonly proposals: readonly Extract<RunEvent, { t: "proposal" }>[]
  readonly followUps: readonly string[]
  readonly costMicros: number
  readonly end:
    | { readonly kind: "working" }
    | {
        readonly kind: "done"
        readonly workedMs: number
        readonly reason: "finished" | "stopped" | "limit"
      }
    | { readonly kind: "error"; readonly message: string }
  readonly lastSeq: number
}

/**
 * Folds stored events into what the person sees. A `turn_reset` drops every earlier event of
 * that turn, so a resumed run shows no half-written text twice.
 */
export function foldRun(events: readonly StoredEvent[]): RunView {
  const reset = new Set<number>()
  let lastSeq = -1
  for (const e of events) {
    if (e.event.t === "turn_reset") reset.add(e.event.turn)
    lastSeq = Math.max(lastSeq, e.seq)
  }
  const kept = [...events]
    .sort((a, b) => a.seq - b.seq)
    .filter((e) => e.event.t === "turn_reset" || !reset.has(e.turn))

  const steps = new Map<string, RunStep>()
  let text = ""
  const artifacts: Extract<RunEvent, { t: "artifact" }>[] = []
  const answers: Extract<RunEvent, { t: "answer" }>[] = []
  const proposals: Extract<RunEvent, { t: "proposal" }>[] = []
  let question: RunView["question"] = null
  let followUps: readonly string[] = []
  let costMicros = 0
  let end: RunView["end"] = { kind: "working" }
  for (const { event } of kept) {
    switch (event.t) {
      case "run_step": {
        const { t: _, ...step } = event
        steps.set(step.id, step)
        break
      }
      case "text":
        text += event.delta
        break
      case "artifact":
        artifacts.push(event)
        break
      case "question":
        question = event
        break
      case "answer":
        answers.push(event)
        if (question?.id === event.questionId) question = null
        break
      case "proposal":
        proposals.push(event)
        break
      case "follow_ups":
        followUps = event.prompts
        break
      case "usage":
        costMicros += event.costMicros
        break
      case "done":
        end = { kind: "done", workedMs: event.workedMs, reason: event.reason }
        break
      case "error":
        end = { kind: "error", message: event.message }
        break
      case "turn_reset":
        break
    }
  }
  return {
    steps: [...steps.values()],
    text,
    artifacts,
    question,
    answers,
    proposals,
    followUps,
    costMicros,
    end,
    lastSeq,
  }
}
