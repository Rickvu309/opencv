import { z } from "zod"
import type { QuestionOption, RunEvent } from "../../domain/coach/events.ts"
import type { AnyCommand } from "../../domain/change/index.ts"
import {
  type RunId,
  type ToolUseId,
  type UserId,
  deriveCommandId,
  stableStringify,
} from "../../domain/ids.ts"
import { ID_NODE_TYPES, TEXT_BLOCK_TYPES } from "../../domain/paper/ids.ts"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import {
  COACH_OP_INPUTS,
  COACH_OP_NAMES,
  type CoachOp,
  type CoachOpName,
  keptView,
  pendingChanges,
} from "../../domain/paper/ops.ts"
import { schemaFor } from "../../domain/paper/schema.ts"
import { ALL_COMMANDS } from "../../domain/registry.ts"
import { columnsOf } from "../../domain/apply/order.ts"
import { STAGE_IDS } from "../../domain/apply/stages.ts"
import { type Clock, LocalDate, daysBetween } from "../../domain/time.ts"
import { CaptureInput, captureJob } from "../apply/capture/capture.ts"
import { readBoard, readJob } from "../apply/read.ts"
import type { Db } from "../db/client.ts"
import { userRead } from "../db/user-tx.ts"
import type { RenderJobs } from "../jobs/render.ts"
import { refusalText, writeCoachOp } from "../paper/coach-ops.ts"
import { listPapers, readPaper, readPrintable } from "../paper/papers.ts"
import { dispatch } from "../registry/dispatch.ts"
import type { ModelClient, ToolDefinition } from "./anthropic.ts"
import { propose } from "./proposals.ts"

/** The API refuses a request with 16 or more strict tools ("compiled grammar is too large"), per gate G3. */
export const MAX_STRICT_TOOLS = 15

export type ToolContext = {
  readonly db: Db
  readonly model: ModelClient
  readonly userId: UserId
  readonly runId: RunId
  readonly toolUseId: ToolUseId
  readonly clock: Clock
  /** The fit verdict, for `check_fit`. Absent in tests, where the verdict is unknown. */
  readonly renders?: RenderJobs
}

export type StepLabel = { readonly label: string; readonly detail?: string }

/** What a tool call produced. Content goes back to the model as the tool result. */
export type ToolOutcome =
  | {
      readonly kind: "result"
      readonly content: string
      readonly isError?: true
      readonly step?: StepLabel
      readonly events?: readonly RunEvent[]
      /** Nothing is left for the model to do after this tool, so the run can end without another call. */
      readonly final?: true
    }
  | { readonly kind: "question"; readonly question: Extract<RunEvent, { t: "question" }> }
  | { readonly kind: "proposal"; readonly proposalId: string; readonly summary: string }

export type CatalogTool = {
  readonly definition: ToolDefinition
  readonly write: boolean
  /** Shown as the active Run step while the tool runs, before its own label is known. */
  readonly working: string
  /** Shows as its own event, a Question or Follow-ups, never as a Run step. */
  readonly quiet?: true
  run(ctx: ToolContext, input: unknown): Promise<ToolOutcome>
}

export type Catalog = ReadonlyMap<string, CatalogTool>

/** `job.move` becomes `job_move`: the API allows no dots in a tool name. */
export const toolName = (command: string) => command.replaceAll(".", "_")

const STRIPPED = new Set([
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "minItems",
  "maxItems",
  "multipleOf",
])

/**
 * Makes a zod schema legal for strict tool use: `oneOf` becomes `anyOf`, length and numeric
 * limits are stripped (zod still checks them on arrival), and a recursive schema or an object
 * that allows extra keys fails, so a bad command stops the boot instead of a request.
 */
export function strictSchema(name: string, schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "throw" }) as Record<
    string,
    unknown
  >
  const walk = (node: unknown, path: string): unknown => {
    if (Array.isArray(node)) return node.map((n, i) => walk(n, `${path}[${i}]`))
    if (!node || typeof node !== "object") return node
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" || key === "$defs" || key === "definitions") {
        throw new Error(`coach tool ${name}: recursive or shared schema at ${path}`)
      }
      if (key === "$schema" || STRIPPED.has(key)) continue
      out[key === "oneOf" ? "anyOf" : key] = walk(value, `${path}.${key}`)
    }
    if (out.type === "object" && out.additionalProperties !== false) {
      throw new Error(`coach tool ${name}: object at ${path || "the root"} allows extra keys`)
    }
    return out
  }
  return walk(json, "") as Record<string, unknown>
}

/** A read tool's schema goes out without `strict`; zod validates its input on arrival. */
function looseSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...json } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>
  return json
}

function commandTool(command: AnyCommand): CatalogTool | null {
  const exposure = command.coach
  if (exposure.tool === "never") return null
  const name = toolName(command.name)
  return {
    write: true,
    working: exposure.describe,
    definition: {
      name,
      description: exposure.describe,
      input_schema: strictSchema(name, command.input),
      strict: true,
    },
    async run(ctx, raw) {
      const parsed = command.input.safeParse(raw)
      if (!parsed.success) return invalid(parsed.error)
      const commandId = deriveCommandId({
        kind: "coach_tool",
        userId: ctx.userId,
        runId: ctx.runId,
        toolUseId: ctx.toolUseId,
      })
      if (exposure.policy(parsed.data) === "confirm") {
        const cause = { userId: ctx.userId, runId: ctx.runId, toolUseId: ctx.toolUseId }
        const proposal = await propose(ctx.db, cause, command, parsed.data)
        if (!proposal) {
          return { kind: "result", content: stableStringify({ code: "not_found" }), isError: true }
        }
        return { kind: "proposal", ...proposal }
      }
      const res = await dispatch(
        ctx.db,
        command.name,
        { commandId, input: raw },
        { kind: "coach", userId: ctx.userId, runId: ctx.runId, toolUseId: ctx.toolUseId },
        ctx.clock,
      )
      if (!res.ok) return { kind: "result", content: stableStringify(res.error), isError: true }
      return {
        kind: "result",
        content: stableStringify(res.value.response.result),
        step: { label: exposure.step?.(parsed.data) ?? exposure.describe },
      }
    },
  }
}

function invalid(error: z.ZodError): ToolOutcome {
  return { kind: "result", content: `Invalid input: ${z.prettifyError(error)}`, isError: true }
}

function readTool<S extends z.ZodType>(spec: {
  readonly name: string
  readonly description: string
  readonly working: string
  readonly quiet?: true
  readonly input: S
  run(ctx: ToolContext, input: z.output<S>): Promise<ToolOutcome>
}): CatalogTool {
  return {
    write: false,
    working: spec.working,
    ...(spec.quiet ? { quiet: true } : {}),
    definition: {
      name: spec.name,
      description: spec.description,
      input_schema: looseSchema(spec.input),
    },
    async run(ctx, raw) {
      const parsed = spec.input.safeParse(raw)
      return parsed.success ? spec.run(ctx, parsed.data) : invalid(parsed.error)
    },
  }
}

/** Plain text of a Paper, one block per line, with a CV's role and bullet counts for the Run step. */
export function paperText(doc: PaperDocJson): { text: string; roles: number; bullets: number } {
  const lines: string[] = []
  let roles = 0
  let bullets = 0
  const inline = (node: PaperDocJson): string =>
    node.text ?? (node.content ?? []).map(inline).join("")
  const walk = (node: PaperDocJson, inList: boolean) => {
    if (node.type === "entry") roles += 1
    if (node.type === "list") {
      for (const item of node.content ?? []) walk(item, true)
      return
    }
    const hasBlocks = (node.content ?? []).some((child) => child.text === undefined)
    if (!hasBlocks && node.type !== "doc") {
      const text = inline(node).trim()
      if (text) {
        lines.push(inList ? `• ${text}` : text)
        if (inList) bullets += 1
      }
      return
    }
    for (const child of node.content ?? []) walk(child, inList)
  }
  walk(doc, false)
  return { text: lines.join("\n"), roles, bullets }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** One line per block with an id, indented by depth: `listItem b7` or `paragraph b8: text`. */
export function paperOutline(doc: PaperDocJson): string {
  const lines: string[] = []
  const inline = (node: PaperDocJson): string =>
    node.text ?? (node.content ?? []).map(inline).join("")
  const walk = (node: PaperDocJson, depth: number) => {
    const id = node.attrs?.id as string | undefined
    const named = id && ID_NODE_TYPES.includes(node.type)
    if (named) {
      const text = (TEXT_BLOCK_TYPES as readonly string[]).includes(node.type)
        ? `: ${inline(node)}`
        : ""
      lines.push(`${"  ".repeat(depth)}${node.type} ${id}${text}`)
    }
    if ((TEXT_BLOCK_TYPES as readonly string[]).includes(node.type)) return
    for (const child of node.content ?? []) walk(child, named ? depth + 1 : depth)
  }
  walk(doc, 0)
  return lines.join("\n")
}

const OP_TOOLS: Record<CoachOpName, { description: string; working: string; done: string }> = {
  replace_text: {
    description:
      "Rewrite the text of one block as a change the person can keep or undo. `expect` must be the block's current text from read_paper. Never invent employers, dates, numbers or qualifications.",
    working: "Editing your Paper",
    done: "Rewrote a line",
  },
  insert_block: {
    description:
      "Add a paragraph or a bullet after a block, as a change the person can keep or undo. A listItem goes after a listItem; a paragraph goes after a paragraph, list or entry.",
    working: "Editing your Paper",
    done: "Added a line",
  },
  delete_block: {
    description:
      "Remove a bullet, paragraph, list, entry or section, as a change the person can keep or undo. `expect` is the block's text from read_paper, lines joined by newlines.",
    working: "Editing your Paper",
    done: "Removed a line",
  },
  move_block: {
    description:
      "Move a bullet, paragraph, entry or section to just after another block, as a change the person can keep or undo.",
    working: "Editing your Paper",
    done: "Moved a block",
  },
}

/** The Paper ops as strict write tools. They write through the step log, never the dispatcher. */
function opTool(name: CoachOpName): CatalogTool {
  const spec = OP_TOOLS[name]
  const input = COACH_OP_INPUTS[name]
  return {
    write: true,
    working: spec.working,
    definition: {
      name,
      description: spec.description,
      input_schema: strictSchema(name, input),
      strict: true,
    },
    async run(ctx, raw) {
      const parsed = input.safeParse(raw)
      if (!parsed.success) return invalid(parsed.error)
      const op = { op: name, ...parsed.data } as CoachOp
      const res = await writeCoachOp(
        ctx.db,
        { userId: ctx.userId, runId: ctx.runId, toolUseId: ctx.toolUseId },
        op,
        ctx.clock,
      )
      if (!res.ok) return { kind: "result", content: refusalText(res.error), isError: true }
      return {
        kind: "result",
        content: stableStringify({ changeId: res.value.changeId, status: "pending" }),
        step: { label: spec.done },
      }
    },
  }
}

const READ_TOOLS: readonly CatalogTool[] = [
  readTool({
    name: "read_paper",
    description:
      "Read one of the person's Papers as an outline, one block per line as `type id: text`. Without paperId, reads their most recently edited CV. Edit tools name blocks by these ids, and `expect` is the text shown here.",
    working: "Reading your Paper",
    input: z.strictObject({ paperId: z.uuid().optional() }),
    async run(ctx, input) {
      const tx = userRead(ctx.db, ctx.userId)
      const id =
        input.paperId ?? (await listPapers(tx)).find((paper) => paper.kind === "cv")?.id ?? null
      const paper = id ? await readPaper(tx, id as Parameters<typeof readPaper>[1]) : null
      if (!paper) return { kind: "result", content: "No such Paper.", isError: true }
      const kept = keptView(schemaFor(paper.kind).nodeFromJSON(paper.doc)).toJSON() as PaperDocJson
      const { roles, bullets } = paperText(kept)
      return {
        kind: "result",
        content: stableStringify({
          paper: { id: paper.id, title: paper.title, kind: paper.kind },
          outline: paperOutline(kept),
        }),
        step: {
          label: `Read ${paper.title}`,
          detail:
            paper.kind === "cv"
              ? `${plural(roles, "role", "roles")}, ${plural(bullets, "bullet", "bullets")}`
              : undefined,
        },
      }
    },
  }),
  readTool({
    name: "read_board",
    description:
      "Read the person's Apply board: every job with its id, number, company, role, stage and deadline, in the order the board shows them. Job tools name a job by its id.",
    working: "Reading your Apply board",
    input: z.strictObject({}),
    async run(ctx) {
      const board = await readBoard(ctx.db, ctx.userId)
      const columns = columnsOf(board.cards, ctx.clock)
      const jobs = STAGE_IDS.flatMap((stage) => columns[stage]).map((card) => ({
        id: card.id,
        number: card.number,
        company: card.company,
        role: card.role,
        stage: card.stage,
        deadline: card.deadline,
      }))
      return {
        kind: "result",
        content: stableStringify({ jobs }),
        step: { label: "Read your Apply board", detail: plural(jobs.length, "job", "jobs") },
      }
    },
  }),
  readTool({
    name: "read_job",
    description:
      "Read one job on the person's Apply board by its number, with its steps and notes.",
    working: "Reading a job",
    input: z.strictObject({ jobNumber: z.number().int().positive() }),
    async run(ctx, input) {
      const job = await readJob(ctx.db, ctx.userId, input.jobNumber)
      if (!job) return { kind: "result", content: "No job with that number.", isError: true }
      return {
        kind: "result",
        content: stableStringify(job as unknown as Parameters<typeof stableStringify>[0]),
        step: { label: `Read the ${job.job.company} job`, detail: job.job.role ?? undefined },
      }
    },
  }),
  readTool({
    name: "capture_job_post",
    description:
      "Read a job post from a link or pasted text and return its role, company and deadline, each quoting the text it came from. It adds nothing to the board.",
    working: "Reading the job post",
    input: CaptureInput,
    async run(ctx, input) {
      const capture = await captureJob({ db: ctx.db, model: ctx.model }, ctx.userId, input)
      return {
        kind: "result",
        content: stableStringify(capture as unknown as Parameters<typeof stableStringify>[0]),
        step: { label: "Read the job post" },
      }
    },
  }),
  readTool({
    name: "check_fit",
    description:
      "Check whether a Paper still fits on one page after your changes, and show the person the Paper with its changes. Call it once after your last edit.",
    working: "Checking it still fits one page",
    input: z.strictObject({ paperId: z.uuid() }),
    async run(ctx, input) {
      const tx = userRead(ctx.db, ctx.userId)
      const paper = await readPrintable(tx, input.paperId as Parameters<typeof readPrintable>[1])
      if (!paper) return { kind: "result", content: "No such Paper.", isError: true }
      const verdict = ctx.renders
        ? await ctx.renders.verdict(input.paperId, () =>
            readPrintable(tx, input.paperId as Parameters<typeof readPrintable>[1]),
          )
        : null
      const changes = pendingChanges(schemaFor(paper.kind).nodeFromJSON(paper.live)).filter(
        (c) => c.runId === ctx.runId,
      ).length
      const fits = verdict ? verdict.fits : null
      return {
        kind: "result",
        content: stableStringify(
          verdict
            ? { fits: verdict.fits, pages: verdict.pages, version: verdict.version }
            : { fits: null, note: "The fit check is not available right now." },
        ),
        step: {
          label: "Check it still fits one page",
          ...(fits === null ? {} : { detail: fits ? "Fits one page" : `${verdict?.pages} pages` }),
        },
        events: [{ t: "artifact", paperId: input.paperId, title: paper.title, changes, fits }],
      }
    },
  }),
  readTool({
    name: "ask_question",
    description:
      "Ask the person one Question when you cannot go on without their choice. Offer jobs by their board number, or short text options. The run waits for the answer.",
    working: "Asking you",
    quiet: true,
    input: z.strictObject({
      prompt: z.string().min(1).max(300),
      jobNumbers: z.array(z.number().int().positive()).max(6).optional(),
      options: z.array(z.string().min(1).max(120)).max(6).optional(),
      allowOther: z.boolean(),
    }),
    async run(ctx, input) {
      const options: QuestionOption[] = []
      if (input.jobNumbers?.length) {
        const board = await readBoard(ctx.db, ctx.userId)
        for (const number of input.jobNumbers) {
          const card = board.cards.find((c) => c.number === number)
          if (!card) continue
          const closesIn = card.deadline
            ? daysBetween(ctx.clock.today, LocalDate.parse(card.deadline))
            : null
          const soon = closesIn !== null && closesIn >= 0 && closesIn <= 7
          options.push({
            id: `job_${number}`,
            label: card.role ?? card.company,
            eyebrow: `${number}  |  ${card.company.toLocaleUpperCase("vi")}`,
            ...(soon ? { detail: closesInText(closesIn), urgent: true } : {}),
          })
        }
      }
      for (const [i, label] of (input.options ?? []).entries()) {
        options.push({ id: `option_${i}`, label })
      }
      return {
        kind: "question",
        question: {
          t: "question",
          id: `q_${ctx.toolUseId}`,
          prompt: input.prompt,
          options,
          allowOther: input.allowOther || options.length === 0,
        },
      }
    },
  }),
  readTool({
    name: "offer_follow_ups",
    description:
      "At the end of a reply, offer the person one or two short next requests they can send with one click, in their language.",
    working: "Finishing up",
    quiet: true,
    input: z.strictObject({ prompts: z.array(z.string().min(1).max(80)).min(1).max(3) }),
    async run(_ctx, input) {
      return {
        kind: "result",
        content: "Shown.",
        events: [{ t: "follow_ups", prompts: input.prompts }],
        final: true,
      }
    },
  }),
]

function closesInText(days: number): string {
  if (days === 0) return "Closes today"
  return `Closes in ${plural(days, "day", "days")}`
}

/**
 * The Coach's tools, built at boot: every command whose `coach` policy is not `never` and the
 * Paper ops (strict), then the read tools (not strict). Fails when the strict count passes the API's limit.
 */
export function buildCatalog(
  commands: readonly AnyCommand[] = ALL_COMMANDS as readonly AnyCommand[],
): Catalog {
  const tools = [
    ...commands.flatMap((c) => commandTool(c) ?? []),
    ...COACH_OP_NAMES.map(opTool),
    ...READ_TOOLS,
  ]
  const strict = tools.filter((t) => t.definition.strict).length
  if (strict > MAX_STRICT_TOOLS) {
    throw new Error(
      `coach tools: ${strict} strict tools, the API refuses more than ${MAX_STRICT_TOOLS}`,
    )
  }
  const catalog = new Map<string, CatalogTool>()
  for (const tool of tools) {
    if (catalog.has(tool.definition.name)) {
      throw new Error(`coach tools: two tools named ${tool.definition.name}`)
    }
    catalog.set(tool.definition.name, tool)
  }
  return catalog
}

export function toolDefinitions(catalog: Catalog): ToolDefinition[] {
  return [...catalog.values()].map((tool) => tool.definition)
}
