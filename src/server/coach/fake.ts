import { readFileSync, readdirSync } from "node:fs"
import { z } from "zod"
import { RunEvent } from "../../domain/coach/events.ts"
import { toNfc } from "../../domain/text.ts"
import type { TranscriptEntry, UsagePurpose } from "../db/schema/coach.ts"
import { fakeImport } from "../paper/import-fake.ts"
import type {
  CoachTurn,
  CoachTurnCall,
  ModelClient,
  StructuredCall,
  StructuredReply,
} from "./anthropic.ts"

/**
 * `COACH_RUNTIME=fake`: scripted answers with the real reply shape, so tests and lanes run
 * every model path with no key and no outside call. Production refuses to start with it.
 */
export function fakeClient(
  scripts: Partial<Record<UsagePurpose, (call: StructuredCall) => unknown>> = FAKE_SCRIPTS,
  coach: FakeCoachOptions = {},
): ModelClient {
  const scenarios = coach.scenarios?.map((s) => Scenario.parse(s)) ?? loadScenarios()
  const speed = coach.speed ?? 1
  return {
    runtime: "fake",
    coachTurn: (call) => playTurn(scenarios, speed, call),
    async structured(call): Promise<StructuredReply> {
      const script = scripts[call.purpose]
      if (!script) return { ok: false, model: "fake", reason: "unavailable", usage: null }
      return {
        ok: true,
        model: "fake",
        output: script(call),
        usage: {
          inputTokens: Math.ceil(call.document.length / 4),
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      }
    },
  }
}

type Quoted = { value: string | null; evidence: string | null }
const none: Quoted = { value: null, evidence: null }

const ROLE_LABEL =
  /^(?:role|position|job title|vị trí(?: tuyển dụng)?|chức danh|tuyển dụng)\s*[:：\-–]\s*(.+)$/iu
const COMPANY_LABEL = /^(?:company|employer|công ty|nhà tuyển dụng|đơn vị)\s*[:：\-–]\s*(.+)$/iu
const COMPANY_LINE = /^(?:công ty|cong ty|ngân hàng|tập đoàn)\b.*$/iu
const DEADLINE =
  /(?:deadline|apply by|hạn nộp(?: hồ sơ)?|hết hạn(?: nộp)?|hạn chót)[^0-9\n]{0,20}(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})/iu

/**
 * Reads a job post the way a person labels one: a labelled line first, then the first line
 * as the role. Every value quotes the text it came from, like the real extraction must.
 */
export function fakeCapture(call: StructuredCall): {
  role: Quoted
  company: Quoted
  deadline: Quoted
} {
  const lines = call.document
    .split("\n")
    .map((line) =>
      line
        .replace(/^[#*\-\s]+/, "")
        .replace(/\*+$/, "")
        .trim(),
    )
    .filter(Boolean)
  const labelled = (pattern: RegExp): Quoted => {
    for (const line of lines) {
      const value = line.match(pattern)?.[1]?.trim()
      if (value) return { value, evidence: value }
    }
    return none
  }
  const first = lines[0]
  const role = labelled(ROLE_LABEL).value
    ? labelled(ROLE_LABEL)
    : first && first.length <= 120 && !COMPANY_LINE.test(first)
      ? { value: first, evidence: first }
      : none
  const companyLabel = labelled(COMPANY_LABEL)
  const companyLine = lines.find((line) => COMPANY_LINE.test(line) && line.length <= 120)
  const company = companyLabel.value
    ? companyLabel
    : companyLine
      ? { value: companyLine, evidence: companyLine }
      : none
  const date = call.document.match(DEADLINE)
  const deadline = date
    ? {
        value: `${date[3]}-${date[2]?.padStart(2, "0")}-${date[1]?.padStart(2, "0")}`,
        evidence: date[0],
      }
    : none
  return { role, company, deadline }
}

const FAKE_SCRIPTS: Partial<Record<UsagePurpose, (call: StructuredCall) => unknown>> = {
  capture: fakeCapture,
  import: fakeImport,
}

const Cue = z.strictObject({
  waitMs: z.number().int().nonnegative().default(0),
  text: z.string().optional(),
  event: z.unknown().optional(),
})

const Scenario = z.strictObject({
  name: z.string(),
  /** Messages that pick this scenario, compared after NFC, trimming and lower-casing. */
  match: z.array(z.string()),
  /**
   * Scripted think time before the first model reply plays. The perf probe times the server,
   * so the fixtures keep it at 0 and script later waits instead.
   */
  firstEventMs: z.number().int().nonnegative().default(0),
  /** One entry per model reply: cues played in order over real time, then the tool calls. */
  turns: z.array(
    z.strictObject({
      script: z.array(Cue).default([]),
      tools: z.array(z.strictObject({ name: z.string(), input: z.unknown() })).default([]),
    }),
  ),
})
export type Scenario = z.infer<typeof Scenario>
export type ScenarioInput = z.input<typeof Scenario>

export type FakeCoachOptions = {
  readonly scenarios?: readonly ScenarioInput[]
  /** Multiplies every scripted delay. Tests pass 0. */
  readonly speed?: number
}

const SCENARIO_DIR = new URL("../../../tests/fixtures/coach/", import.meta.url)

export function loadScenarios(dir: URL = SCENARIO_DIR): Scenario[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => Scenario.parse(JSON.parse(readFileSync(new URL(name, dir), "utf8"))))
}

const normalize = (text: string) => toNfc(text).trim().toLowerCase()
const VIETNAMESE = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/iu

/** The scenario for the person's message: an exact match, else the Vietnamese or English default. */
export function pickScenario(scenarios: readonly Scenario[], message: string): Scenario {
  const key = normalize(message)
  const exact = scenarios.find((s) => s.match.some((m) => normalize(m) === key))
  if (exact) return exact
  const fallback = VIETNAMESE.test(message) ? "default-vi" : "default-en"
  const found = scenarios.find((s) => s.name === fallback)
  if (!found) throw new Error(`no fake scenario named ${fallback}`)
  return found
}

type Block = { type?: string; text?: string; tool_use_id?: string; content?: unknown }

function blocks(entry: TranscriptEntry | undefined): Block[] {
  return (entry?.content ?? []) as Block[]
}

/** The person's message is the last text block of the run's first entry. */
function personMessage(messages: readonly TranscriptEntry[]): string {
  return blocks(messages[0]).findLast((b) => b.type === "text")?.text ?? ""
}

/** Every tool result so far, newest last, parsed as JSON when it is JSON. */
function toolResults(messages: readonly TranscriptEntry[]): unknown[] {
  return messages
    .filter((m) => m.role === "user")
    .flatMap((m) => blocks(m).filter((b) => b.type === "tool_result"))
    .map((b) => {
      const raw = typeof b.content === "string" ? b.content : ""
      try {
        return JSON.parse(raw) as unknown
      } catch {
        return raw
      }
    })
}

type Open = { readonly paperId: string | null; readonly jobs: string }

/**
 * Fills `$paper.id`, `$paper.title` and `$answer` from the tool results the run already has,
 * so a scenario can point at the seeded Paper and the person's answer without knowing ids.
 * `$open.paperId` is the Paper the message carries, and drops its key when there is none.
 * `$open.jobs` is the jobs the message carries, as "#12, #14".
 */
function fill(value: unknown, results: readonly unknown[], open: Open): unknown {
  if (value === "$open.paperId") return open.paperId ?? undefined
  const paper = results.findLast(
    (r): r is { paper: { id: string; title: string } } =>
      typeof r === "object" && r !== null && "paper" in r,
  )?.paper
  const answer = results.findLast(
    (r): r is { answer: string } => typeof r === "object" && r !== null && "answer" in r,
  )?.answer
  const outline = results.findLast(
    (r): r is { outline: string } => typeof r === "object" && r !== null && "outline" in r,
  )?.outline
  const block = outlineRef(outline ?? "", value)
  if (block !== null) return block
  const swap = (text: string) =>
    text
      .replaceAll("$paper.id", paper?.id ?? "")
      .replaceAll("$paper.title", paper?.title ?? "")
      .replaceAll("$answer", answer ?? "")
      .replaceAll("$open.jobs", open.jobs)
  if (typeof value === "string") return swap(value)
  if (Array.isArray(value)) return value.map((v) => fill(v, results, open))
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .map(([k, v]) => [k, fill(v, results, open)])
        .filter(([, v]) => v !== undefined),
    )
  }
  return value
}

/**
 * `$blockId:<words>` is the id of the first outline block whose text holds the words, and
 * `$itemId:<words>` the id of the list item around it, so a scenario names blocks by their text.
 */
function outlineRef(outline: string, value: unknown): string | null {
  if (typeof value !== "string") return null
  const ref = value.match(/^\$(blockId|itemId):(.+)$/u)
  if (!ref) return null
  const lines = outline.split("\n")
  const at = lines.findIndex((line) => line.includes(": ") && line.includes(ref[2]!))
  if (at < 0) return ""
  const id = (line: string) => line.trim().split(" ")[1]?.replace(/:$/u, "") ?? ""
  if (ref[1] === "blockId") return id(lines[at]!)
  const parent = lines.slice(0, at).findLast((line) => line.trim().startsWith("listItem "))
  return parent ? id(parent) : ""
}

function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!signal.aborted)
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve(true)
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    signal.addEventListener("abort", onAbort, { once: true })
  })
}

const NO_USAGE = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }

/**
 * Plays the scenario turn whose index is the number of model replies in the conversation, so a
 * resumed run picks up at the same turn. Tool use ids derive from that index, like a replay.
 */
async function playTurn(
  scenarios: readonly Scenario[],
  speed: number,
  call: CoachTurnCall,
): Promise<CoachTurn> {
  const scenario = pickScenario(scenarios, personMessage(call.messages))
  const index = call.messages.filter((m) => m.role === "assistant").length
  const turn = scenario.turns[index] ?? { script: [], tools: [] }
  const results = toolResults(call.messages)
  const prompt = blocks(call.messages[0]).find((b) => b.type === "text")?.text ?? ""
  const open: Open = {
    paperId: prompt.match(/\(paperId ([0-9a-f-]{36})\)/u)?.[1] ?? null,
    jobs: prompt.match(/They attached these jobs from Apply: (.+)\.$/mu)?.[1] ?? "",
  }
  let text = ""
  if (index === 0 && !(await sleep(scenario.firstEventMs * speed, call.signal))) return aborted()
  for (const cue of turn.script) {
    if (!(await sleep(cue.waitMs * speed, call.signal))) return aborted()
    if (cue.event !== undefined) call.onEvent?.(RunEvent.parse(fill(cue.event, results, open)))
    if (cue.text === undefined) continue
    const said = toNfc(String(fill(cue.text, results, open)))
    for (const word of said.split(/(?<=\s)/u)) {
      call.onText(word)
      text += word
      if (!(await sleep(WORD_MS * speed, call.signal))) return aborted()
    }
  }
  const toolUses = turn.tools.map((tool, i) => ({
    id: `toolu_fake_${index}_${i}`,
    name: tool.name,
    input: fill(tool.input, results, open),
  }))
  return {
    ok: true,
    model: "fake",
    content: [
      ...(text ? [{ type: "text", text }] : []),
      ...toolUses.map((use) => ({ type: "tool_use", ...use })),
    ],
    toolUses,
    usage: NO_USAGE,
  }
}

const WORD_MS = 70

function aborted(): CoachTurn {
  return { ok: false, model: "fake", reason: "aborted", usage: null }
}
