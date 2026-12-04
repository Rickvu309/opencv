import type { StructuredCall } from "../coach/anthropic.ts"

type Ref = { text: string; lines: number[] }
type Block = { type: "paragraph" | "bullet"; text: string; lines: number[] }
type Entry = { type: "entry"; title: Ref; date: Ref | null; blocks: Block[] }
type Section = { kind: string; title: Ref; children: (Entry | Block)[] }

const HEADINGS: Record<string, string> = {
  experience: "experience",
  "work experience": "experience",
  "kinh nghiệm": "experience",
  "kinh nghiệm làm việc": "experience",
  education: "education",
  "học vấn": "education",
  skills: "skills",
  "kỹ năng": "skills",
  projects: "projects",
  "dự án": "projects",
  activities: "activities",
  "hoạt động": "activities",
}
const NOT_CONTENT =
  /^(?:page|trang)\s+\d+(?:\s*(?:of|\/)\s*\d+)?$|^(?:curriculum vitae|resume|résumé|cv)$/iu
const BULLET = /^[•●▪*–-]\s*/u
const CONTACT = /@|\d{3}|linkedin|github|https?:/iu
const DATE_AT_END =
  /\s((?:\d{1,2}\/)?\d{4}(?:\s*[–-]\s*(?:(?:\d{1,2}\/)?\d{4}|now|present|nay))?)$/iu

/**
 * `COACH_RUNTIME=fake` for imports: maps numbered lines the way a person reads a plain CV. The
 * first line is the name, contact lines follow, known headings open sections, "•" lines are
 * bullets and a line ending in a date is an entry. Page numbers and a "Curriculum vitae"
 * heading are left unplaced, so the review screen always has lines to show.
 */
export function fakeImport(call: StructuredCall) {
  const lines = call.document.split("\n").flatMap((raw) => {
    const match = raw.match(/^L(\d+): (.*)$/u)
    return match ? [{ n: Number(match[1]), text: match[2]!.trim() }] : []
  })
  const header = { name: { text: "", lines: [] as number[] }, contact: [] as Ref[] }
  const sections: Section[] = []
  const unplaced: { line: number; reason: string }[] = []
  let entry: Entry | null = null

  for (const { n, text } of lines) {
    const section = sections.at(-1)
    const kind = HEADINGS[text.toLowerCase()]
    if (NOT_CONTENT.test(text)) {
      unplaced.push({ line: n, reason: "Not part of the CV" })
    } else if (!header.name.text) {
      header.name = { text, lines: [n] }
    } else if (kind) {
      sections.push({ kind, title: { text, lines: [n] }, children: [] })
      entry = null
    } else if (!section) {
      if (CONTACT.test(text)) {
        for (const part of text.split(/\s+[|·]\s+/u))
          header.contact.push({ text: part, lines: [n] })
      } else {
        unplaced.push({ line: n, reason: "Before the first section" })
      }
    } else if (BULLET.test(text)) {
      const block: Block = { type: "bullet", text: text.replace(BULLET, ""), lines: [n] }
      if (entry) entry.blocks.push(block)
      else section.children.push(block)
    } else {
      const date = section.kind === "skills" ? null : text.match(DATE_AT_END)
      if (date) {
        entry = {
          type: "entry",
          title: { text: text.slice(0, date.index).replace(/[,\s]+$/u, ""), lines: [n] },
          date: { text: date[1]!, lines: [n] },
          blocks: [],
        }
        section.children.push(entry)
      } else if (entry) {
        entry.blocks.push({ type: "paragraph", text, lines: [n] })
      } else {
        section.children.push({ type: "paragraph", text, lines: [n] })
      }
    }
  }
  return { header, sections, unplaced }
}
