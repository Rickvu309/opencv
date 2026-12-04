import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  type ParagraphChild,
  TextRun,
} from "docx"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import { MAX_INDENT } from "../../domain/paper/lists.ts"
import type { PaperKind } from "../../domain/paper/templates.ts"
import { FONT_FACES } from "../../web/ui/fonts/fonts.ts"
import { designOf } from "./print.ts"

const TWIP_PER_PX = 15
/** sheet.css's margins and base sizes, in px. */
const MARGIN_PX = { wide: { y: 88, x: 104 }, normal: { y: 72, x: 88 }, narrow: { y: 48, x: 56 } }
const SIZE_PX = { 10: 13, 10.5: 14, 11: 15, 12: 16 }
const A4 = { width: 11906, height: 16838 }
const INDENT_TW = 24 * TWIP_PER_PX
const MUTED = "59595B"
/** Inline dates, as G1d chose for the PDF: the date follows the title after an en space. */
const DATE_GAP = " "

type Run = { readonly bold?: boolean; readonly color?: string }

/**
 * The Paper as an editable Word file, built from the document JSON in the kept view: the name
 * and section titles are headings 1 and 2, each entry title with its date is heading 3, and
 * lists use Word numbering. Layout may differ from the PDF, which W4.16 already says.
 */
export async function paperDocx(kind: PaperKind, keptDoc: PaperDocJson, title: string) {
  const design = designOf(keptDoc)
  // The name the Font menu shows, which Word knows: "Calibri" rather than its lookalike Carlito.
  const family = FONT_FACES[design.font].label
  const half = SIZE_PX[design.size] * 1.5
  const margin = MARGIN_PX[design.margins]
  const lists = { count: 0 }
  const body = (keptDoc.content ?? []).flatMap((node) => blocks(node, lists))
  const heading = (id: string, name: string, size: number, level: number) => ({
    id,
    name,
    basedOn: "Normal",
    next: "Normal",
    quickFormat: true,
    run: { font: family, size, bold: true, color: "1A1A1A" },
    paragraph: { outlineLevel: level, spacing: { before: level === 0 ? 0 : 160, after: 40 } },
  })
  const levels = (
    format: (typeof LevelFormat)[keyof typeof LevelFormat],
    text: (l: number) => string,
  ) =>
    Array.from({ length: MAX_INDENT + 1 }, (_, level) => ({
      level,
      format,
      text: text(level),
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: (level + 1) * INDENT_TW, hanging: INDENT_TW } } },
    }))
  const doc = new Document({
    creator: "opencv",
    title,
    styles: {
      default: { document: { run: { font: family, size: half, color: "1A1A1A" } } },
      paragraphStyles: [
        heading("Heading1", "heading 1", half * 2, 0),
        heading("Heading2", "heading 2", half, 1),
        heading("Heading3", "heading 3", half, 2),
      ],
    },
    numbering: {
      config: [
        { reference: "bullet", levels: levels(LevelFormat.BULLET, () => "•") },
        { reference: "numbered", levels: levels(LevelFormat.DECIMAL, (l) => `%${l + 1}.`) },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: A4,
            margin: {
              top: margin.y * TWIP_PER_PX,
              bottom: margin.y * TWIP_PER_PX,
              left: margin.x * TWIP_PER_PX,
              right: margin.x * TWIP_PER_PX,
            },
          },
        },
        children: body.length > 0 || kind === "letter" ? body : [new Paragraph({})],
      },
    ],
  })
  return new Uint8Array(await Packer.toBuffer(doc))
}

function blocks(node: PaperDocJson, lists: { count: number }): Paragraph[] {
  const inner = () => (node.content ?? []).flatMap((child) => blocks(child, lists))
  switch (node.type) {
    case "name":
      return [new Paragraph({ heading: HeadingLevel.HEADING_1, children: inline(node) })]
    case "sectionTitle":
      return [new Paragraph({ heading: HeadingLevel.HEADING_2, children: inline(node) })]
    case "entry": {
      const [titleNode, dateNode, ...rest] = node.content ?? []
      const date = dateNode ? inline(dateNode, { bold: false, color: MUTED }) : []
      const titleRuns = titleNode ? inline(titleNode) : []
      const head = new Paragraph({
        heading: HeadingLevel.HEADING_3,
        children: [
          ...titleRuns,
          ...(date.length > 0 ? [new TextRun({ text: DATE_GAP }), ...date] : []),
        ],
      })
      return [head, ...rest.flatMap((child) => blocks(child, lists))]
    }
    case "contact":
    case "entryTitle":
    case "entryDate":
    case "paragraph":
      return [new Paragraph({ alignment: alignOf(node), children: inline(node) })]
    case "list":
      return listItems(node, lists)
    default:
      return inner()
  }
}

function listItems(list: PaperDocJson, lists: { count: number }): Paragraph[] {
  const style = list.attrs?.style
  const instance = ++lists.count
  return (list.content ?? []).flatMap((item) => {
    const level = indentOf(item)
    const [first, ...more] = (item.content ?? []).filter((c) => c.type === "paragraph")
    const runs = first ? inline(first) : []
    const head =
      style === "check"
        ? new Paragraph({
            indent: { left: (level + 1) * INDENT_TW, hanging: INDENT_TW },
            children: [
              new TextRun({ text: item.attrs?.checked === true ? "☒\t" : "☐\t" }),
              ...runs,
            ],
          })
        : new Paragraph({
            numbering: { reference: style === "numbered" ? "numbered" : "bullet", level, instance },
            children: runs,
          })
    const rest = more.map(
      (p) => new Paragraph({ indent: { left: (level + 1) * INDENT_TW }, children: inline(p) }),
    )
    return [head, ...rest]
  })
}

/** Text in the kept view: pending insertions are left out, pending deletions stay. */
function inline(node: PaperDocJson, base: Run = {}): ParagraphChild[] {
  const out: ParagraphChild[] = []
  for (const child of node.content ?? []) {
    if (child.type !== "text" || !child.text) continue
    const marks = child.marks ?? []
    if (marks.some((m) => m.type === "insertion")) continue
    const has = (type: string) => marks.some((m) => m.type === type)
    const run = {
      text: child.text.normalize("NFC"),
      bold: base.bold === false ? false : has("bold") || undefined,
      italics: has("italic") || undefined,
      underline: has("underline") ? {} : undefined,
      strike: has("strike") || undefined,
      color: base.color,
    }
    const href = (marks.find((m) => m.type === "link")?.attrs as { href?: unknown } | undefined)
      ?.href
    if (typeof href === "string" && /^(https?:|mailto:)/i.test(href)) {
      out.push(
        new ExternalHyperlink({
          link: href,
          children: [new TextRun({ ...run, style: "Hyperlink" })],
        }),
      )
    } else {
      out.push(new TextRun(run))
    }
  }
  return out
}

function alignOf(node: PaperDocJson) {
  const align = node.attrs?.align
  if (align === "center") return AlignmentType.CENTER
  if (align === "right") return AlignmentType.RIGHT
  if (align === "justify") return AlignmentType.JUSTIFIED
  return undefined
}

function indentOf(node: PaperDocJson): number {
  const indent = node.attrs?.indent
  return typeof indent === "number" &&
    Number.isInteger(indent) &&
    indent >= 0 &&
    indent <= MAX_INDENT
    ? indent
    : 0
}
