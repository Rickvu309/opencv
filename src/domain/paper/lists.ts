import { z } from "zod"

/** How deep a list item or paragraph sits. Indent and outdent move one level. */
export const MAX_INDENT = 4

export const LIST_STYLES = ["bullet", "numbered", "check"] as const
export type ListStyle = (typeof LIST_STYLES)[number]

type Counter = "decimal" | "zero" | "lower-alpha" | "upper-alpha" | "lower-roman" | "upper-roman"

/**
 * The numbered list presets of W4.10, by the marker their first item shows. Each names the
 * counter and the suffix per level; `outline` joins the parents' numbers as in "1.2.1.".
 */
export const NUMBERINGS = {
  "1.": { levels: ["decimal", "lower-alpha", "lower-roman"], suffix: "." },
  "1)": { levels: ["decimal", "lower-alpha", "lower-roman"], suffix: ")" },
  "1.1.": { levels: ["decimal"], suffix: ".", outline: true },
  "A.": { levels: ["upper-alpha", "upper-roman", "decimal"], suffix: "." },
  "01.": { levels: ["zero", "lower-alpha", "lower-roman"], suffix: "." },
} as const satisfies Record<
  string,
  { levels: readonly Counter[]; suffix: string; outline?: boolean }
>
export type Numbering = keyof typeof NUMBERINGS
export const Numbering = z.enum(Object.keys(NUMBERINGS) as [Numbering, ...Numbering[]])

const BULLETS = ["•", "◦", "▪"]

export type ListItemShape = { readonly indent: number; readonly checked: boolean | null }
export type ListShape = {
  readonly style: ListStyle
  readonly numbering: Numbering | null
  readonly items: readonly ListItemShape[]
}

/**
 * The marker each item shows. Markers are real characters, so the editor, the page and the
 * PDF text layer all read the same "•" or "1.2.1.".
 */
export function listMarkers(list: ListShape): string[] {
  if (list.style === "bullet") return list.items.map((i) => BULLETS[i.indent % BULLETS.length]!)
  if (list.style === "check") return list.items.map((i) => (i.checked ? "☑" : "☐"))
  const preset = NUMBERINGS[list.numbering ?? "1."]
  const counts: number[] = []
  return list.items.map(({ indent }) => {
    counts.length = indent + 1
    for (let level = 0; level < indent; level++) counts[level] ??= 1
    counts[indent] = (counts[indent] ?? 0) + 1
    const format = (level: number) =>
      formatCounter(counts[level]!, preset.levels[level % preset.levels.length]!)
    const parts =
      "outline" in preset
        ? counts.map((_, level) => format(level)).join(preset.suffix)
        : format(indent)
    return parts + preset.suffix
  })
}

function formatCounter(n: number, counter: Counter): string {
  switch (counter) {
    case "decimal":
      return String(n)
    case "zero":
      return String(n).padStart(2, "0")
    case "lower-alpha":
      return alpha(n)
    case "upper-alpha":
      return alpha(n).toUpperCase()
    case "lower-roman":
      return roman(n).toLowerCase()
    case "upper-roman":
      return roman(n)
  }
}

function alpha(n: number): string {
  let out = ""
  for (let rest = n; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    out = String.fromCharCode(97 + ((rest - 1) % 26)) + out
  }
  return out
}

const ROMAN: [number, string][] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
]

function roman(n: number): string {
  let out = ""
  let rest = n
  for (const [value, digits] of ROMAN) {
    while (rest >= value) {
      out += digits
      rest -= value
    }
  }
  return out
}
