// Turns archive/v1 Papers (a flat ProseMirror doc: text blocks, tables, images, dividers,
// page breaks) into the current Paper schema. Text is kept in order and stored as NFC.
//
//   node scripts/cutover/convert-papers.mjs --check <export-dir>
//
// reads papers.ndjson from export-v1.mjs and reports, per Paper, what the converter dropped
// and whether any text would be lost. It writes nothing.
import { createReadStream } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { pathToFileURL } from "node:url"
import { Node, Schema } from "prosemirror-model"
import { Step } from "prosemirror-transform"
import { uuidV5 } from "../../src/domain/ids.ts"
import { MAX_INDENT } from "../../src/domain/paper/lists.ts"
import { PAPER_MARKS, SPACINGS, parsePaperDoc } from "../../src/domain/paper/schema.ts"
import { DEFAULT_DESIGN } from "../../src/domain/paper/templates.ts"

const v1BlockId = { id: { default: "" } }

/** archive/v1's `packages/paper-engine/src/schema.ts`, needed to replay its step log. */
export const v1Schema = new Schema({
  nodes: {
    doc: { content: "block+", attrs: { schema: { default: 1 }, page: {}, template: {} } },
    text_block: {
      group: "block",
      content: "inline*",
      marks: "_",
      attrs: {
        ...v1BlockId,
        kind: { default: "paragraph" },
        list: { default: null },
        level: { default: 0 },
        align: { default: "left" },
        lineSpacing: { default: null },
        keepWithNext: { default: null },
        rightTabMpt: { default: null },
      },
    },
    image: {
      group: "block",
      atom: true,
      attrs: {
        ...v1BlockId,
        fileId: {},
        widthMpt: {},
        heightMpt: {},
        align: { default: "left" },
        alt: { default: "" },
      },
    },
    table: {
      group: "block",
      content: "table_row+",
      isolating: true,
      attrs: { ...v1BlockId, columnsMpt: {}, borders: { default: "none" } },
    },
    table_row: { content: "table_cell+", isolating: true },
    table_cell: { content: "inline*", marks: "_", isolating: true },
    divider: { group: "block", atom: true, attrs: v1BlockId },
    page_break: { group: "block", atom: true, attrs: v1BlockId },
    text: { group: "inline" },
    hard_break: { group: "inline", inline: true },
  },
  marks: {
    bold: {},
    italic: {},
    underline: {},
    strike: {},
    link: { attrs: { href: {} }, inclusive: false },
    color: { attrs: { value: {} } },
    font: { attrs: { family: {} } },
    size: { attrs: { mpt: {} } },
  },
})

/**
 * The Paper as the old app showed it: the stored snapshot with every later change replayed,
 * as archive/v1's `headDoc` did. Throws when a step does not apply.
 */
export function headDocV1(snapshot, changes = []) {
  let doc = Node.fromJSON(v1Schema, snapshot)
  for (const change of changes) {
    for (const json of change.steps) {
      const result = Step.fromJSON(v1Schema, json).apply(doc)
      if (!result.doc) throw new Error(`step from version ${change.from} failed: ${result.failed}`)
      doc = result.doc
    }
  }
  return doc.toJSON()
}

const squash = (text) => text.normalize("NFC").replace(/\s+/gu, " ").trim()

/** The visible text of an old Paper in reading order, NFC, with whitespace folded. */
export function v1Text(doc) {
  const parts = []
  const walk = (node) => {
    if (node.type === "text") parts.push(node.text)
    else if (node.type === "hard_break") parts.push(" ")
    for (const child of node.content ?? []) walk(child)
    if (node.type === "text_block" || node.type === "table_cell") parts.push(" ")
  }
  walk(doc)
  return squash(parts.join(""))
}

const TEXT_BLOCKS = new Set([
  "name",
  "contact",
  "sectionTitle",
  "entryTitle",
  "entryDate",
  "paragraph",
])

/** The visible text of a current Paper in reading order, folded the same way as `v1Text`. */
export function paperText(doc) {
  const parts = []
  const walk = (node) => {
    if (node.type === "text") parts.push(node.text)
    for (const child of node.content ?? []) walk(child)
    if (TEXT_BLOCKS.has(node.type)) parts.push(" ")
  }
  walk(doc)
  return squash(parts.join(""))
}

const MARK_ORDER = Object.keys(PAPER_MARKS)
const KEPT_MARKS = new Set(["bold", "italic", "underline", "strike", "link"])
/** Marks each text node type takes in the current schema. */
const ALLOWED = {
  name: new Set(),
  sectionTitle: new Set(),
  entryDate: new Set(),
  contact: new Set(["link"]),
  entryTitle: KEPT_MARKS,
  paragraph: KEPT_MARKS,
}

const SECTION_KINDS = [
  ["experience", /experience|employment|work history|kinh nghiệm|công việc/u],
  ["education", /education|học vấn|đào tạo|trình độ/u],
  ["skills", /skill|kỹ năng|kĩ năng/u],
  ["projects", /project|dự án/u],
  ["activities", /activit|volunteer|hoạt động|tình nguyện/u],
]

function sectionKind(title) {
  const folded = title.normalize("NFC").toLowerCase()
  return SECTION_KINDS.find(([, pattern]) => pattern.test(folded))?.[0] ?? "custom"
}

function nearestSpacing(value) {
  if (typeof value !== "number") return 1
  return SPACINGS.reduce((best, s) => (Math.abs(s - value) < Math.abs(best - value) ? s : best), 1)
}

/**
 * Converts one Paper. Returns the new doc JSON and counts of what had no place in the new
 * schema: images, dividers, page breaks and color, font or size marks. None of them hold text.
 * A Paper the structured mapping cannot express falls back to plain paragraphs.
 */
export function convertPaper(kind, v1Doc, paperId) {
  const dropped = { image: 0, divider: 0, page_break: 0, mark: 0, indent: 0 }
  let n = 0
  const newId = () => uuidV5(`v1-paper:${paperId}:${n++}`)
  try {
    const doc = kind === "cv" ? cvDoc(v1Doc, newId, dropped) : letterDoc(v1Doc, newId, dropped)
    const parsed = parsePaperDoc(kind, doc)
    if (!parsed.ok) throw new Error(parsed.error)
    if (paperText(doc) !== v1Text(v1Doc)) throw new Error("text changed")
    return { doc, dropped, fellBack: false }
  } catch {
    n = 0
    const doc = plainDoc(kind, v1Doc, newId)
    const parsed = parsePaperDoc(kind, doc)
    if (!parsed.ok) throw new Error(`Paper ${paperId}: the plain fallback is not a valid Paper`)
    return { doc, dropped, fellBack: true }
  }
}

/** Old inline runs as lines of new text nodes, split at hard breaks, with only `allowed` marks. */
function lines(content, allowed, dropped) {
  const out = [[]]
  for (const run of content ?? []) {
    if (run.type === "hard_break") {
      out.push([])
      continue
    }
    if (run.type !== "text" || !run.text) continue
    const marks = []
    for (const mark of run.marks ?? []) {
      if (!KEPT_MARKS.has(mark.type)) dropped.mark++
      else if (allowed.has(mark.type))
        marks.push(mark.type === "link" ? { type: "link", attrs: { href: mark.attrs.href } } : mark)
    }
    marks.sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type))
    push(out[out.length - 1], run.text.normalize("NFC"), marks)
  }
  return out
}

function push(line, text, marks) {
  if (!text) return
  const last = line[line.length - 1]
  const json = (m) => JSON.stringify(m ?? [])
  if (last && json(last.marks) === json(marks)) {
    line[line.length - 1] = { ...last, text: last.text + text }
    return
  }
  line.push(marks.length > 0 ? { type: "text", text, marks } : { type: "text", text })
}

/** One line: hard breaks become spaces, for nodes that hold a single line. */
function oneLine(content, allowed, dropped) {
  const out = []
  lines(content, allowed, dropped).forEach((line, i) => {
    if (i > 0) push(out, " ", [])
    for (const node of line) push(out, node.text, node.marks ?? [])
  })
  return out
}

/** Splits a run list at its first tab: an entry's title and its date. */
function splitAtTab(nodes) {
  const before = []
  const after = []
  let seen = false
  for (const node of nodes) {
    if (seen) {
      after.push(node)
      continue
    }
    const at = node.text.indexOf("\t")
    if (at < 0) {
      before.push(node)
      continue
    }
    seen = true
    const head = node.text.slice(0, at)
    const tail = node.text.slice(at + 1)
    if (head) before.push({ ...node, text: head })
    if (tail) after.push({ ...node, text: tail })
  }
  return [before, after]
}

const withContent = (node, content) => (content.length > 0 ? { ...node, content } : node)

function paragraphs(block, newId, dropped, style = "normal") {
  return lines(block.content, ALLOWED.paragraph, dropped).map((line) =>
    withContent(
      {
        type: "paragraph",
        attrs: {
          id: newId(),
          style,
          align: block.attrs?.align ?? "left",
          indent: 0,
          spacing: nearestSpacing(block.attrs?.lineSpacing),
        },
      },
      line,
    ),
  )
}

function tableRows(block, newId, dropped) {
  return (block.content ?? []).map((row) => {
    const cells = []
    ;(row.content ?? []).forEach((cell, i) => {
      if (i > 0) push(cells, "\t", [])
      for (const node of oneLine(cell.content, ALLOWED.paragraph, dropped))
        push(cells, node.text, node.marks ?? [])
    })
    return withContent(
      {
        type: "paragraph",
        attrs: { id: newId(), style: "normal", align: "left", indent: 0, spacing: 1 },
      },
      cells,
    )
  })
}

const LETTER_STYLES = { title: "title", subtitle: "subtitle", heading: "h1", subheading: "h2" }

/** Appends one old block to `into`, keeping a run of list items in one list. */
function placeBlock(block, into, state, newId, dropped, style = "normal") {
  if (block.type === "text_block" && block.attrs?.list) {
    const listStyle = block.attrs.list === "numbered" ? "numbered" : "bullet"
    if (!state.list || state.list.into !== into || state.list.style !== listStyle) {
      const list = {
        type: "list",
        attrs: { id: newId(), style: listStyle, numbering: null, strike: true },
        content: [],
      }
      into.push(list)
      state.list = { into, style: listStyle, node: list }
    }
    const level = block.attrs.level ?? 0
    if (level > MAX_INDENT) dropped.indent++
    state.list.node.content.push({
      type: "listItem",
      attrs: { id: newId(), checked: null, indent: Math.min(level, MAX_INDENT) },
      content: [
        withContent(
          {
            type: "paragraph",
            attrs: {
              id: newId(),
              style: "normal",
              align: block.attrs.align ?? "left",
              indent: 0,
              spacing: 1,
            },
          },
          oneLine(block.content, ALLOWED.paragraph, dropped),
        ),
      ],
    })
    return
  }
  state.list = null
  if (block.type === "text_block") into.push(...paragraphs(block, newId, dropped, style))
  else if (block.type === "table") into.push(...tableRows(block, newId, dropped))
  else if (block.type in dropped) dropped[block.type]++
}

function letterDoc(v1Doc, newId, dropped) {
  const content = []
  const state = { list: null }
  for (const block of v1Doc.content ?? []) {
    const style = LETTER_STYLES[block.attrs?.kind] ?? "normal"
    placeBlock(block, content, state, newId, dropped, style)
  }
  if (content.length === 0) content.push(emptyParagraph(newId))
  return { type: "doc", attrs: { design: DEFAULT_DESIGN }, content }
}

const emptyParagraph = (newId) => ({
  type: "paragraph",
  attrs: { id: newId(), style: "normal", align: "left", indent: 0, spacing: 1 },
})

const isText = (block, ...kinds) =>
  block?.type === "text_block" &&
  !block.attrs?.list &&
  kinds.includes(block.attrs?.kind ?? "paragraph")

/**
 * A CV: a leading title becomes the name and the block right after it the contact line.
 * Each heading opens a section, each subheading an entry ("Company<tab>2022 - 2024" splits into
 * title and date), and everything else lands in the open entry or section in order.
 */
function cvDoc(v1Doc, newId, dropped) {
  const blocks = [...(v1Doc.content ?? [])]
  let name = []
  let contact = []
  if (isText(blocks[0], "title")) name = oneLine(blocks.shift().content, ALLOWED.name, dropped)
  if (isText(blocks[0], "subtitle", "paragraph"))
    contact = oneLine(blocks.shift().content, ALLOWED.contact, dropped)

  const sections = []
  const state = { list: null }
  let section = null
  let entry = null
  const openSection = (title) => {
    section = {
      type: "section",
      attrs: { id: newId(), suggest: null, kind: sectionKind(title.map((t) => t.text).join("")) },
      content: [withContent({ type: "sectionTitle", attrs: { id: newId() } }, title)],
    }
    sections.push(section)
    entry = null
    state.list = null
  }

  for (const block of blocks) {
    if (isText(block, "heading")) {
      openSection(oneLine(block.content, ALLOWED.sectionTitle, dropped))
      continue
    }
    if (!section) openSection([])
    if (isText(block, "subheading")) {
      const [title, date] = splitAtTab(oneLine(block.content, ALLOWED.entryTitle, dropped))
      entry = {
        type: "entry",
        attrs: { id: newId(), suggest: null },
        content: [
          withContent({ type: "entryTitle", attrs: { id: newId() } }, title),
          withContent(
            { type: "entryDate", attrs: { id: newId() } },
            date.map(({ text }) => ({ type: "text", text })),
          ),
        ],
      }
      section.content.push(entry)
      state.list = null
      continue
    }
    const style =
      block.attrs?.kind === "title"
        ? "title"
        : block.attrs?.kind === "subtitle"
          ? "subtitle"
          : "normal"
    placeBlock(block, (entry ?? section).content, state, newId, dropped, style)
  }

  const header = {
    type: "header",
    attrs: { id: newId() },
    content: [
      withContent({ type: "name", attrs: { id: newId() } }, name),
      withContent({ type: "contact", attrs: { id: newId() } }, contact),
    ],
  }
  return { type: "doc", attrs: { design: DEFAULT_DESIGN }, content: [header, ...sections] }
}

/** Every line of text as a plain paragraph, with no marks. */
function plainDoc(kind, v1Doc, newId) {
  const content = []
  const walk = (node) => {
    if (node.type === "text_block" || node.type === "table_row") {
      const text = squash(v1Text({ type: "doc", content: [node] }))
      content.push(withContent(emptyParagraph(newId), text ? [{ type: "text", text }] : []))
      return
    }
    for (const child of node.content ?? []) walk(child)
  }
  walk(v1Doc)
  if (kind === "letter") {
    if (content.length === 0) content.push(emptyParagraph(newId))
    return { type: "doc", attrs: { design: DEFAULT_DESIGN }, content }
  }
  const header = {
    type: "header",
    attrs: { id: newId() },
    content: [
      { type: "name", attrs: { id: newId() } },
      { type: "contact", attrs: { id: newId() } },
    ],
  }
  const section = {
    type: "section",
    attrs: { id: newId(), suggest: null, kind: "custom" },
    content: [{ type: "sectionTitle", attrs: { id: newId() } }, ...content],
  }
  return { type: "doc", attrs: { design: DEFAULT_DESIGN }, content: [header, section] }
}

/** The new kind for an old `paper_docs.kind`. archive/v1 had `cv` and `letter`. */
export const kindOf = (v1Kind) => (v1Kind === "cv" ? "cv" : "letter")

/** Reads an export's papers.ndjson one row at a time. */
export async function* readNdjson(path) {
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Number.POSITIVE_INFINITY })
  for await (const line of rl) if (line.trim()) yield JSON.parse(line)
}

async function check(dir) {
  const totals = { papers: 0, fellBack: 0, replayFailed: 0, textLost: 0, dropped: {} }
  for await (const paper of readNdjson(join(dir, "papers.ndjson"))) {
    totals.papers++
    let head
    try {
      head = headDocV1(paper.snapshot, paper.changes)
    } catch (e) {
      totals.replayFailed++
      console.error(`${paper.id}: replay failed: ${e.message}`)
      continue
    }
    const { doc, dropped, fellBack } = convertPaper(kindOf(paper.kind), head, paper.id)
    if (fellBack) totals.fellBack++
    if (paperText(doc) !== v1Text(head)) {
      totals.textLost++
      console.error(`${paper.id}: text differs after conversion`)
    }
    for (const [k, v] of Object.entries(dropped)) totals.dropped[k] = (totals.dropped[k] ?? 0) + v
  }
  console.log(JSON.stringify(totals))
  return totals.replayFailed + totals.textLost === 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const at = process.argv.indexOf("--check")
  const dir = at >= 0 ? process.argv[at + 1] : undefined
  if (!dir) {
    console.error("usage: node scripts/cutover/convert-papers.mjs --check <export-dir>")
    process.exit(2)
  }
  process.exit((await check(dir)) ? 0 : 1)
}
