import type { QuestionOption, RunEvent, StepCopy } from "../../domain/coach/events.ts"
import { stageSpec } from "../../domain/apply/stages.ts"

/**
 * Expand, then contract. The image before this one reads a Run step's `label` and `detail`, a
 * Proposal's `summary` and a Question option's `detail` as English text, and knows nothing of
 * `copy` or `closesIn`. Every event this image writes carries both, so a rollback still reads the
 * runs written here; readers here prefer `copy`. Delete this file, and the optional legacy
 * fields in `domain/coach/events.ts`, once no image older than this one can run.
 */
const WORKING: Readonly<Record<string, string>> = {
  read_paper: "Reading your Paper",
  read_board: "Reading your Apply board",
  read_job: "Reading a job",
  capture_job_post: "Reading the job post",
  check_fit: "Checking it still fits one page",
  replace_text: "Editing your Paper",
  insert_block: "Editing your Paper",
  delete_block: "Editing your Paper",
  move_block: "Editing your Paper",
  job_add: "Adding jobs to your board",
  job_linkCv: "Linking a CV to a job",
  job_move: "Moving a job",
  paper_duplicate: "Making a Tailored copy",
}

const OP_DONE: Readonly<Record<Extract<StepCopy, { kind: "op_done" }>["op"], string>> = {
  replace_text: "Rewrote a line",
  insert_block: "Added a line",
  delete_block: "Removed a line",
  move_block: "Moved a block",
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function legacyStep(copy: StepCopy): { readonly label: string; readonly detail?: string } {
  switch (copy.kind) {
    case "working":
      return { label: WORKING[copy.tool] ?? "Working" }
    case "op_done":
      return { label: OP_DONE[copy.op] }
    case "read_paper":
      return copy.cv
        ? {
            label: `Read ${copy.title}`,
            detail: `${count(copy.cv.roles, "role", "roles")}, ${count(copy.cv.bullets, "bullet", "bullets")}`,
          }
        : { label: `Read ${copy.title}` }
    case "read_board":
      return { label: "Read your Apply board", detail: count(copy.jobs, "job", "jobs") }
    case "read_job":
      return { label: `Read the ${copy.company} job`, ...(copy.role ? { detail: copy.role } : {}) }
    case "read_post":
      return { label: "Read the job post" }
    case "checked_fit":
      return copy.pages === null
        ? { label: "Check it still fits one page" }
        : {
            label: "Check it still fits one page",
            detail: copy.pages <= 1 ? "Fits one page" : count(copy.pages, "page", "pages"),
          }
    case "jobs_added":
      return {
        label: copy.count === 1 ? "Added a job to Maybe?" : `Added ${copy.count} jobs to Maybe?`,
      }
    case "cv_linked":
      return { label: copy.linked ? "Linked the CV to the job" : "Unlinked the CV" }
    case "job_moved":
      return { label: `Moved a job to ${stageSpec(copy.to).name}` }
    case "tailored_copy":
      return { label: "Made a Tailored copy" }
    case "move_job": {
      const stage = stageSpec(copy.to).name
      return { label: copy.job ? `Move ${copy.job} to ${stage}` : `Move this job to ${stage}` }
    }
  }
}

const legacyDeadline = (days: number) =>
  days === 0 ? "Closes today" : `Closes in ${count(days, "day", "days")}`

const withDeadline = (option: QuestionOption): QuestionOption =>
  option.closesIn === undefined || option.detail !== undefined
    ? option
    : { ...option, detail: legacyDeadline(option.closesIn) }

/** The event as this image writes it: typed copy plus the text the image before reads. */
export function withLegacyText(event: RunEvent): RunEvent {
  switch (event.t) {
    case "run_step": {
      if (!event.copy || event.label !== undefined) return event
      const { label, detail } = legacyStep(event.copy)
      return {
        ...event,
        label,
        ...(detail !== undefined && event.detail === undefined ? { detail } : {}),
      }
    }
    case "proposal":
      return event.copy && event.summary === undefined
        ? { ...event, summary: legacyStep(event.copy).label }
        : event
    case "question":
      return { ...event, options: event.options.map(withDeadline) }
    default:
      return event
  }
}
