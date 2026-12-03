import { readFileSync } from "node:fs"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import { DEFAULT_DESIGN, Design, type PaperKind, TEMPLATES } from "../../domain/paper/templates.ts"
import { FONT_FACES } from "../../web/ui/fonts/fonts.ts"
import { renderPageHtml } from "./thumbnail.ts"

/** The editor's own files: the print HTML lays out with exactly the CSS and fonts the sheet uses. */
const WEB = new URL("../../web/", import.meta.url)
const read = (path: string) => readFileSync(new URL(path, WEB), "utf8")

const TEMPLATE_CSS = ["sheet", ...TEMPLATES]
  .map((name) => read(`features/paper/templates/${name}.css`))
  .join("\n")

/** The sheet's @font-face rules, with the folder their relative URLs start from. */
const FACE_SHEETS = [{ css: "ui/fonts/faces.css", base: "ui/fonts/" }] as const

/**
 * The editable's own text rules (editor.css), so lines break where they break in the editor.
 * `.p-nb` keeps a hyphenated word whole. The sheet grows past one page: Chromium paginates it.
 * `.p-fill` fills the sheet's 8px gap after a marker with plain spaces, which `white-space:pre`
 * keeps, ending where the item's text starts. Without it pdfminer reads a narrow face's bullets
 * as their own column (G1d). The marker keeps its width: max(10px, marker) + 8px.
 */
const PRINT_CSS = `html,body{margin:0;padding:0;background:#fff}
.paper-sheet{white-space:break-spaces;font-variant-ligatures:none;font-feature-settings:"liga" 0}
.paper-sheet a.p-link{color:inherit}
.paper-sheet .p-nb{white-space:nowrap}
.paper-sheet .p-item{gap:0}
.paper-sheet .p-marker{display:flex;min-width:18px}
.paper-sheet .p-fill{flex:1 0 auto;width:8px;overflow:hidden;white-space:pre;direction:rtl}`

const faceCache = new Map<string, string>()

/** The family's @font-face rules with each WOFF2 inlined, so `page.setContent` needs no server. */
function fontCss(family: string): string {
  const cached = faceCache.get(family)
  if (cached !== undefined) return cached
  let css = ""
  for (const sheet of FACE_SHEETS) {
    for (const rule of read(sheet.css).match(/@font-face\s*\{[^}]*\}/g) ?? []) {
      if (!rule.includes(`font-family: "${family}"`)) continue
      css += rule.replace(/url\("\.\/([^"]+)"\)/g, (_, file: string) => {
        const bytes = readFileSync(new URL(sheet.base + file, WEB))
        return `url("data:font/woff2;base64,${bytes.toString("base64")}")`
      })
    }
  }
  faceCache.set(family, css)
  return css
}

export function designOf(doc: PaperDocJson): Design {
  const parsed = Design.safeParse(doc.attrs?.design)
  return parsed.success ? parsed.data : DEFAULT_DESIGN
}

/**
 * The whole Paper as one self-contained HTML page in the kept view: pending Coach insertions
 * left out, pending deletions still in. The PDF worker and the fit verdict both load it.
 */
export function printDocument(kind: PaperKind, keptDoc: PaperDocJson, title: string): string {
  const design = designOf(keptDoc)
  const page = renderPageHtml(kind, keptDoc, { print: true })
  return (
    `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeText(title)}</title>` +
    `<style>${fontCss(FONT_FACES[design.font].family)}\n${TEMPLATE_CSS}\n${PRINT_CSS}</style>` +
    `</head><body>${page}</body></html>`
  ).normalize("NFC")
}

function escapeText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}
