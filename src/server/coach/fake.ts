import type { UsagePurpose } from "../db/schema/coach.ts"
import type { ModelClient, StructuredCall, StructuredReply } from "./anthropic.ts"

/**
 * `COACH_RUNTIME=fake`: scripted answers with the real reply shape, so tests and lanes run
 * every model path with no key and no outside call. Production refuses to start with it.
 */
export function fakeClient(
  scripts: Partial<Record<UsagePurpose, (call: StructuredCall) => unknown>> = FAKE_SCRIPTS,
): ModelClient {
  return {
    runtime: "fake",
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
}
