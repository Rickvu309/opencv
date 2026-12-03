import type { PaperDocJson } from "../../domain/paper/json.ts"
import { SPACINGS } from "../../domain/paper/schema.ts"
import { LIST_STYLES, MAX_INDENT, Numbering, listMarkers } from "../../domain/paper/lists.ts"
import { DEFAULT_DESIGN, Design, type PaperKind } from "../../domain/paper/templates.ts"

/** About what one A4 page holds. Past it the sheet clips anyway, so the library skips the rest. */
const PAGE_ONE_CHARS = 4000

/** `print` makes links real anchors and keeps hyphenated words on one line, for the PDF text layer. */
type Budget = { left: number; readonly print: boolean }

/**
 * The read-only page as HTML, in the kept view: pending Coach insertions are left out and
 * pending deletions still read as text. The template CSS styles it, and the library scales
 * it down for the thumbnail. All text is escaped here.
 */
export function renderPageHtml(
  kind: PaperKind,
  doc: PaperDocJson,
  options: { readonly pageOne?: boolean; readonly print?: boolean } = {},
): string {
  const parsed = Design.safeParse(doc.attrs?.design)
  const design = parsed.success ? parsed.data : DEFAULT_DESIGN
  const budget: Budget = {
    left: options.pageOne ? PAGE_ONE_CHARS : Number.POSITIVE_INFINITY,
    print: options.print === true,
  }
  const body = children(doc, budget)
  return (
    `<article class="paper-sheet" lang="vi" data-kind="${kind}" data-template="${design.template}"` +
    ` data-font="${design.font}" data-density="${design.density}" data-margins="${design.margins}"` +
    ` data-size="${String(design.size).replace(".", "-")}">${body}</article>`
  )
}

function children(node: PaperDocJson, budget: Budget): string {
  let out = ""
  for (const child of node.content ?? []) {
    if (budget.left <= 0) break
    out += render(child, budget)
  }
  return out
}

function render(node: PaperDocJson, budget: Budget): string {
  const inner = () => children(node, budget)
  switch (node.type) {
    case "header":
      return `<header class="p-header">${inner()}</header>`
    case "name":
      return `<h1 class="p-name">${inner()}</h1>`
    case "contact":
      return `<p class="p-contact">${inner()}</p>`
    case "section":
      return `<section class="p-section" data-section="${token(node.attrs?.kind)}">${inner()}</section>`
    case "sectionTitle":
      return `<h2 class="p-section-title">${inner()}</h2>`
    case "entry":
      return `<div class="p-entry">${inner()}</div>`
    case "entryTitle":
      return `<p class="p-entry-title">${inner()}</p>`
    case "entryDate":
      return `<p class="p-entry-date">${inner()}</p>`
    case "paragraph": {
      const align = token(node.attrs?.align)
      const attrs = `data-indent="${indentOf(node)}" data-spacing="${spacingOf(node)}"`
      return `<p class="p-para" data-style="${token(node.attrs?.style)}" data-align="${align}" ${attrs}>${inner()}</p>`
    }
    case "list": {
      const strike = node.attrs?.strike === false ? "false" : "true"
      return `<div class="p-list" data-style="${token(node.attrs?.style)}" data-strike="${strike}">${listItems(node, budget)}</div>`
    }
    case "text":
      return text(node, budget)
    default:
      return inner()
  }
}

/** Bullets and numbers are real characters, so the PDF text layer carries them too. */
function listItems(list: PaperDocJson, budget: Budget): string {
  const items = list.content ?? []
  const numbering = Numbering.safeParse(list.attrs?.numbering)
  const style = LIST_STYLES.find((s) => s === list.attrs?.style) ?? "bullet"
  const markers = listMarkers({
    style,
    numbering: numbering.success ? numbering.data : null,
    items: items.map((item) => ({ indent: indentOf(item), checked: item.attrs?.checked === true })),
  })
  let out = ""
  for (const [i, item] of items.entries()) {
    if (budget.left <= 0) break
    const checked = style === "check" ? ` data-checked="${item.attrs?.checked === true}"` : ""
    const fill = budget.print ? `<span class="p-fill">${"\u00a0".repeat(12)}</span>` : ""
    out += `<div class="p-item" data-indent="${indentOf(item)}"${checked}><span class="p-marker">${markers[i]}${fill}</span><div>${children(item, budget)}</div></div>`
  }
  return out
}

function spacingOf(node: PaperDocJson): string {
  const spacing = node.attrs?.spacing
  return typeof spacing === "number" && SPACINGS.includes(spacing as never) ? String(spacing) : "1"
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

const MARK_TAGS: Record<string, string> = {
  bold: "strong",
  italic: "em",
  underline: "u",
  strike: "s",
}

function text(node: PaperDocJson, budget: Budget): string {
  const marks = node.marks ?? []
  if (marks.some((m) => m.type === "insertion")) return ""
  const value = node.text ?? ""
  budget.left -= value.length
  let html = escapeHtml(value)
  // A line break after a hyphen makes pdftotext drop the hyphen (G1d), so print keeps such words whole.
  if (budget.print) html = html.replace(/\S*-\S*/g, (word) => `<span class="p-nb">${word}</span>`)
  for (const mark of marks) {
    const tag = MARK_TAGS[mark.type]
    if (tag) html = `<${tag}>${html}</${tag}>`
    else if (mark.type === "link") html = link(html, mark.attrs, budget.print)
    else if (mark.type === "color" || mark.type === "highlight") {
      const value = token((mark.attrs as { token?: unknown } | undefined)?.token)
      html = `<span data-${mark.type}="${value}">${html}</span>`
    }
  }
  return html
}

/** On the page a link is styled text. In print it is an anchor, so the PDF link is clickable. */
function link(html: string, attrs: object | undefined, print: boolean): string {
  const href = (attrs as { href?: unknown } | undefined)?.href
  if (!print || typeof href !== "string" || !/^(https?:|mailto:)/i.test(href)) {
    return `<span class="p-link">${html}</span>`
  }
  return `<a class="p-link" href="${escapeHtml(href)}">${html}</a>`
}

/** Attribute values from stored JSON reach HTML only as lowercase words. */
function token(value: unknown): string {
  return typeof value === "string" && /^[a-z0-9.-]{1,24}$/.test(value) ? value : ""
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}
