/** A CV longer than this is not a CV, and would cost too much to map. */
export const MAX_LINES = 600
export const MAX_CHARS = 40_000

/** NFC, trimmed, with empty lines dropped. */
export function cleanLines(lines: readonly string[]): string[] {
  return lines.map((l) => l.normalize("NFC").replace(/\s+/gu, " ").trim()).filter(Boolean)
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  nbsp: " ",
}

/**
 * Lines of mammoth's HTML. Word's list paragraphs keep a "•" in front, because the raw text
 * drops them and G1f saw bullets read as paragraphs without it.
 */
export function htmlLines(html: string): string[] {
  const text = html
    .replace(/<li[^>]*>/g, "\n• ")
    .replace(/<\/(p|h[1-6]|li|td|tr|table|ul|ol)>|<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#?\w+);/g, (match, name: string) =>
      name.startsWith("#x")
        ? String.fromCodePoint(Number.parseInt(name.slice(2), 16))
        : name.startsWith("#") && name !== "#39"
          ? String.fromCodePoint(Number(name.slice(1)))
          : (ENTITIES[name] ?? match),
    )
  return cleanLines(text.split("\n"))
}

/** What the model reads: one line per source line, numbered from L1. */
export function numberedText(lines: readonly string[]): string {
  return lines.map((line, i) => `L${i + 1}: ${line}`).join("\n")
}
