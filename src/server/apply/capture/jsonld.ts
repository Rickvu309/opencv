import { z } from "zod"
import { LocalDate } from "../../../domain/time.ts"

/** What a schema.org `JobPosting` gives for the add form. */
export type JobPostingFields = {
  readonly role: string | null
  readonly company: string | null
  readonly deadline: LocalDate | null
  /** The posting's description as plain text, for the model when a field is missing. */
  readonly text: string
}

const Named = z.union([z.string(), z.looseObject({ name: z.unknown() })])

/** Only the fields we read. Everything else on a page's JSON-LD is ignored. */
const JobPosting = z.looseObject({
  "@type": z.union([z.string(), z.array(z.string())]),
  title: z.string().optional().catch(undefined),
  hiringOrganization: Named.optional().catch(undefined),
  validThrough: z.string().optional().catch(undefined),
  description: z.string().optional().catch(undefined),
})

/** A JSON-LD block past this size, or nodes nested past this depth, are not a job post. */
const MAX_BLOCK_CHARS = 512 * 1024
const MAX_DEPTH = 6

const SCRIPT =
  /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi

/** The first `JobPosting` on the page, from any JSON-LD block, inside arrays and `@graph`. */
export function readJobPosting(html: string): JobPostingFields | null {
  for (const match of html.matchAll(SCRIPT)) {
    const block = (match[1] ?? "").trim()
    if (block.length > MAX_BLOCK_CHARS) continue
    let data: unknown
    try {
      data = JSON.parse(block)
    } catch {
      continue
    }
    for (const node of nodes(data)) {
      const posting = JobPosting.safeParse(node)
      if (!posting.success) continue
      const types = [posting.data["@type"]].flat()
      if (!types.some((t) => /(^|\/)JobPosting$/.test(t))) continue
      const org = posting.data.hiringOrganization
      const company =
        typeof org === "string" ? org : typeof org?.name === "string" ? org.name : null
      return {
        role: clean(posting.data.title),
        company: clean(company),
        deadline: deadlineOf(posting.data.validThrough),
        text: htmlToText(posting.data.description ?? ""),
      }
    }
  }
  return null
}

function nodes(data: unknown, depth = 0): unknown[] {
  if (depth > MAX_DEPTH) return []
  if (Array.isArray(data)) return data.flatMap((item) => nodes(item, depth + 1))
  if (data && typeof data === "object") {
    const graph = (data as { "@graph"?: unknown })["@graph"]
    return [data, ...(graph ? nodes(graph, depth + 1) : [])]
  }
  return []
}

/**
 * The calendar date part of `validThrough`, never converted between zones. CareerViet writes
 * a local 23:59 with a `Z`, so converting moves every deadline a day late (gate G4).
 */
export function deadlineOf(validThrough: string | undefined): LocalDate | null {
  const date = validThrough?.trim().match(/^(\d{4}-\d{2}-\d{2})(?:$|[T ])/)?.[1]
  const parsed = LocalDate.safeParse(date)
  return parsed.success ? parsed.data : null
}

function clean(value: string | null | undefined): string | null {
  const text = value ? htmlToText(value) : ""
  return text ? text.normalize("NFC") : null
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code =
        name[1] === "x" || name[1] === "X"
          ? Number.parseInt(name.slice(2), 16)
          : Number(name.slice(1))
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })
}

/** Readable text from HTML: no scripts or styles, block tags as line breaks, entities decoded. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}
