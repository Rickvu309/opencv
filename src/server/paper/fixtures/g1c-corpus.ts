import { readFileSync } from "node:fs"
import type { PaperDocJson } from "../../../domain/paper/json.ts"

/** The G1c/G1d corpus from `spike/g1cd`: 30 CVs, 15 Vietnamese and 15 English, fit, near and over. */
type Inline = string | readonly (string | { readonly text: string; readonly href: string })[]
type SpikeBlock =
  | { readonly type: "paragraph"; readonly inline: Inline }
  | { readonly type: "list"; readonly items: readonly Inline[] }
type SpikeEntry = {
  readonly type: "entry"
  readonly title: Inline
  readonly date: string
  readonly blocks: readonly SpikeBlock[]
}
export type SpikeCv = {
  readonly id: string
  readonly class: "fit" | "near" | "over"
  readonly doc: {
    readonly design: {
      template: string
      font: string
      size: number
      density: string
      margins: string
    }
    readonly header: { readonly name: string; readonly contact: Inline }
    readonly sections: readonly {
      readonly kind: string
      readonly title: string
      readonly children: readonly (SpikeEntry | SpikeBlock)[]
    }[]
  }
}

export type CorpusCv = {
  readonly id: string
  readonly class: SpikeCv["class"]
  readonly doc: PaperDocJson
  /** Every word in reading order, NFC, with "•" before each bullet. */
  readonly words: readonly string[]
  readonly links: readonly string[]
  readonly sections: number
  readonly entries: number
  readonly bullets: number
}

const spike = JSON.parse(
  readFileSync(new URL("./g1c-corpus.json", import.meta.url), "utf8"),
) as readonly SpikeCv[]

const runs = (inline: Inline): PaperDocJson[] =>
  (typeof inline === "string" ? [inline] : inline)
    .filter((r) => (typeof r === "string" ? r : r.text) !== "")
    .map((r) =>
      typeof r === "string"
        ? { type: "text", text: r }
        : { type: "text", text: r.text, marks: [{ type: "link", attrs: { href: r.href } }] },
    )
const plain = (inline: Inline) =>
  (typeof inline === "string" ? [inline] : inline)
    .map((r) => (typeof r === "string" ? r : r.text))
    .join("")
const hrefs = (inline: Inline) =>
  typeof inline === "string" ? [] : inline.flatMap((r) => (typeof r === "string" ? [] : [r.href]))

function block(b: SpikeBlock): PaperDocJson {
  if (b.type === "paragraph") return { type: "paragraph", content: runs(b.inline) }
  return {
    type: "list",
    attrs: { style: "bullet" },
    content: b.items.map((item) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: runs(item) }],
    })),
  }
}

export function corpusCv(cv: SpikeCv): CorpusCv {
  const { design, header, sections } = cv.doc
  const words: string[] = [header.name, plain(header.contact)]
  const links = [...hrefs(header.contact)]
  let entries = 0
  let bullets = 0
  const blockWords = (b: SpikeBlock) => {
    if (b.type === "paragraph") {
      words.push(plain(b.inline))
      links.push(...hrefs(b.inline))
    } else {
      for (const item of b.items) {
        words.push("•", plain(item))
        links.push(...hrefs(item))
        bullets++
      }
    }
  }
  const content: PaperDocJson[] = [
    {
      type: "header",
      content: [
        { type: "name", content: runs(header.name) },
        { type: "contact", content: runs(header.contact) },
      ],
    },
  ]
  for (const s of sections) {
    words.push(s.title)
    const children: PaperDocJson[] = [{ type: "sectionTitle", content: runs(s.title) }]
    for (const c of s.children) {
      if (c.type === "entry") {
        entries++
        words.push(plain(c.title), c.date)
        links.push(...hrefs(c.title))
        c.blocks.forEach(blockWords)
        children.push({
          type: "entry",
          content: [
            { type: "entryTitle", content: runs(c.title) },
            { type: "entryDate", content: runs(c.date) },
            ...c.blocks.map(block),
          ],
        })
      } else {
        blockWords(c)
        children.push(block(c))
      }
    }
    content.push({ type: "section", attrs: { kind: s.kind }, content: children })
  }
  return {
    id: cv.id,
    class: cv.class,
    doc: {
      type: "doc",
      attrs: {
        design: {
          template: "classic",
          // Be Vietnam Pro is not in the Font menu. Noto Sans keeps a second Vietnamese face.
          font: design.font === "inter" ? "inter" : "noto-sans",
          size: design.size,
          density: design.density,
          margins: design.margins,
        },
      },
      content,
    },
    words: words.join(" ").normalize("NFC").split(/\s+/).filter(Boolean),
    links,
    sections: sections.length,
    entries,
    bullets,
  }
}

export const G1C_CORPUS: readonly CorpusCv[] = spike.map(corpusCv)
