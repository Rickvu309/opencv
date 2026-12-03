import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { parseAst } from "vite"
import { describe, expect, it } from "vitest"

/**
 * Copy that reads the same in every language: product and format names from GLOSSARY.md, each
 * language's own name in the Language setting, and the scheme a link field starts with.
 */
const SAME_IN_EVERY_LANGUAGE = new Set([
  "Coach",
  "Paper",
  "Apply",
  "opencv",
  "PDF",
  "PNG",
  "JPEG",
  "WEBP",
  "English",
  "Tiếng Việt",
  "https://",
])
/** JSX props and object keys whose string is read by a person, or by a screen reader. */
const COPY_KEYS = new Set(["label", "aria-label", "title", "placeholder", "description"])
const TOAST = /^toast(\.\w+)?$/

type Node = { type: string; start: number; [key: string]: unknown }

const isNode = (v: unknown): v is Node =>
  !!v && typeof v === "object" && typeof (v as Node).type === "string"
const nameOf = (n: unknown): string | undefined => {
  if (!isNode(n)) return undefined
  if (n.type === "Identifier" || n.type === "JSXIdentifier") return n.name as string
  if (n.type === "Literal" && typeof n.value === "string") return n.value
  if (n.type === "MemberExpression") return `${nameOf(n.object)}.${nameOf(n.property)}`
  return undefined
}

/** The raw strings a value can evaluate to: literals, template text, and both arms of a choice. */
function rawStrings(n: unknown): Node[] {
  if (!isNode(n)) return []
  if (n.type === "JSXExpressionContainer") return rawStrings(n.expression)
  if (n.type === "Literal" && typeof n.value === "string") return [n]
  if (n.type === "TemplateLiteral") return n.quasis as Node[]
  if (n.type === "ConditionalExpression")
    return [...rawStrings(n.consequent), ...rawStrings(n.alternate)]
  if (n.type === "LogicalExpression") return rawStrings(n.right)
  return []
}

const textOf = (n: Node) =>
  n.type === "TemplateElement" ? (n.value as { cooked: string }).cooked : (n.value as string)
const isCopy = (text: string) => /\p{L}/u.test(text) && !SAME_IN_EVERY_LANGUAGE.has(text.trim())

export function rawCopy(file: string, src = readFileSync(file, "utf8")): string[] {
  const found: string[] = []
  const flag = (nodes: Node[]) => {
    for (const n of nodes) {
      const text = textOf(n)
      if (isCopy(text))
        found.push(`${file}:${src.slice(0, n.start).split("\n").length} ${JSON.stringify(text)}`)
    }
  }
  // A toast's action label, title or description.
  const visitToastOptions = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(visitToastOptions)
    if (!isNode(n)) return
    if (n.type === "Property" && COPY_KEYS.has(nameOf(n.key) ?? "")) flag(rawStrings(n.value))
    for (const [key, value] of Object.entries(n)) if (key !== "parent") visitToastOptions(value)
  }
  const visit = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(visit)
    if (!isNode(n)) return
    if (n.type === "JSXAttribute" && COPY_KEYS.has(nameOf(n.name) ?? "")) flag(rawStrings(n.value))
    if (n.type === "CallExpression" && TOAST.test(nameOf(n.callee) ?? "")) {
      const [message, ...options] = n.arguments as unknown[]
      flag(rawStrings(message))
      options.forEach(visitToastOptions)
    }
    for (const [key, value] of Object.entries(n)) if (key !== "parent") visit(value)
  }
  visit(parseAst(src, { lang: file.endsWith("x") ? "tsx" : "ts" }))
  return found
}

describe("copy outside Lingui", () => {
  it("finds a raw label, toast and conditional title", () => {
    const src = `toast.success("Link copied"); toast(t\`Fine\`, { action: { label: "Discard" } }); const a = <B label="Align" title={x ? "On" : t\`Off\`} aria-label="Coach" />; const c = { title: "text-[30px]" }`
    expect(rawCopy("probe.tsx", src).map((f) => f.split(" ").slice(1).join(" "))).toEqual([
      '"Link copied"',
      '"Discard"',
      '"Align"',
      '"On"',
    ])
  })

  // Every label, aria-label, title, placeholder and toast in the app goes through Lingui, so the
  // Vietnamese UI shows no English. Product names in SAME_IN_EVERY_LANGUAGE are allowed.
  it("has no raw copy in labels, titles, placeholders or toasts", () => {
    const files = execFileSync(
      "git",
      ["ls-files", "src/web/**/*.tsx", "src/web/**/*.ts", "src/web/*.tsx"],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter(
        (f) =>
          f && !/\.test\.tsx?$/.test(f) && !f.includes("/routes/dev.") && !f.includes("/dev-kit/"),
      )
    expect(files.flatMap((f) => rawCopy(f))).toEqual([])
  })
})
