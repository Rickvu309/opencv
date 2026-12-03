import type { StageId } from "../apply/stages.ts"

/** One row of `apply/jobs.csv` in the export (W6.4 "Export your data"). */
export type ExportJob = {
  readonly number: number
  readonly role: string
  readonly company: string
  readonly stage: StageId
  readonly deadline: string | null
  readonly link: string | null
  readonly appliedOn: string | null
  readonly followUpOn: string | null
  readonly replyBy: string | null
  readonly closedOn: string | null
  readonly note: string
}

const COLUMNS = [
  ["number", "Number"],
  ["role", "Role"],
  ["company", "Company"],
  ["stage", "Stage"],
  ["deadline", "Deadline"],
  ["link", "Link"],
  ["appliedOn", "Applied on"],
  ["followUpOn", "Follow up on"],
  ["replyBy", "Reply by"],
  ["closedOn", "Closed on"],
  ["note", "Note"],
] as const satisfies readonly (readonly [keyof ExportJob, string])[]

/** A spreadsheet runs a cell that starts with one of these as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/

export const csvCell = (value: string | number | null) => {
  const raw = value === null ? "" : String(value)
  const text = FORMULA_START.test(raw) ? `'${raw}` : raw
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** RFC 4180 with CRLF line ends and a BOM, so Excel reads Vietnamese text as UTF-8. */
export function boardCsv(jobs: readonly ExportJob[]): string {
  const lines = [
    COLUMNS.map(([, label]) => label),
    ...jobs.map((job) => COLUMNS.map(([key]) => csvCell(job[key]))),
  ]
  return `﻿${lines.map((line) => line.join(",")).join("\r\n")}\r\n`
}

/** A file name for each Paper, safe on every system and unique inside the zip. */
export function paperFileNames(titles: readonly string[]): string[] {
  const used = new Set<string>()
  return titles.map((title) => {
    const printable = Array.from(title.normalize("NFC"), (ch) => (ch < " " ? " " : ch)).join("")
    const base =
      printable
        .replace(/[\\/:*?"<>|]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80) || "Untitled"
    let name = base
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`
    used.add(name.toLowerCase())
    return name
  })
}
