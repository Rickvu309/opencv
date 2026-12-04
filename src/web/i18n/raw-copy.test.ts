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
  if (n.type === "TSAsExpression" || n.type === "TSSatisfiesExpression")
    return rawStrings(n.expression)
  return []
}

const textOf = (n: Node) =>
  n.type === "TemplateElement"
    ? (n.value as { cooked: string }).cooked
    : n.type === "JSXText"
      ? (n.value as string).replace(/\s+/g, " ")
      : (n.value as string)
const isCopy = (text: string) => {
  let rest = text
  for (const name of SAME_IN_EVERY_LANGUAGE) rest = rest.replaceAll(name, "")
  return /\p{L}/u.test(rest)
}
/** Lingui's JSX macros, whose text is the message, and `kbd`, whose text is a key. */
const MACROS = new Set(["Trans", "Plural", "Select", "SelectOrdinal", "kbd"])
/**
 * A string a domain function returns is copy when it reads as words: a capital first letter or a
 * space between letters. Ids, kinds and CSS classes such as `over` or `almost_full` are not.
 */
const isProse = (text: string) =>
  isCopy(text) && (/^\s*\p{Lu}/u.test(text) || /\p{L}\s+\p{L}/u.test(text))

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
  const domain = file.startsWith("src/domain/")
  const i18n = file.startsWith("src/web/i18n/")
  // Words a domain function hands back end up on screen; domain/ returns data instead. An i18n
  // function typed to return a string puts its words on screen too, so they come from Lingui.
  // One typed to return an id union, such as `chatGroup`, returns data.
  const returnsWords = (fn: Node) => {
    const type = (fn.returnType as Node | undefined)?.typeAnnotation as Node | undefined
    return !type || type.type === "TSStringKeyword"
  }
  const visit = (n: unknown, checking = domain || i18n): void => {
    if (Array.isArray(n)) return n.forEach((c) => visit(c, checking))
    if (!isNode(n)) return
    if (
      i18n &&
      (n.type === "FunctionDeclaration" ||
        n.type === "FunctionExpression" ||
        n.type === "ArrowFunctionExpression")
    )
      checking = returnsWords(n)
    if (checking) {
      const returned =
        n.type === "ReturnStatement"
          ? n.argument
          : n.type === "ArrowFunctionExpression" && n.expression
            ? n.body
            : undefined
      flag(rawStrings(returned).filter((r) => isProse(textOf(r))))
    }
    const children = () => {
      for (const [key, value] of Object.entries(n)) if (key !== "parent") visit(value, checking)
    }
    if (domain) return children()
    if (n.type === "JSXElement" && MACROS.has(nameOf((n.openingElement as Node).name) ?? "")) return
    if (n.type === "JSXText") flag([n])
    if (n.type === "JSXAttribute" && COPY_KEYS.has(nameOf(n.name) ?? "")) flag(rawStrings(n.value))
    if (n.type === "CallExpression" && TOAST.test(nameOf(n.callee) ?? "")) {
      const [message, ...options] = n.arguments as unknown[]
      flag(rawStrings(message))
      options.forEach(visitToastOptions)
    }
    children()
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

  it("finds JSX text, and words a domain or i18n function returns outside Lingui", () => {
    const jsx = `const a = <p className="flex gap-2">Interview with Mi <b>{name}</b> · Coach</p>`
    expect(rawCopy("src/web/probe.tsx", jsx).map((f) => f.split(" ").slice(1).join(" "))).toEqual([
      '"Interview with Mi "',
    ])
    const domain = `export function label(fit) {
      if (fit.kind === "fits") return "Fits"
      if (fit.kind === "almost") return { kind: "almost_full" }
      return fit.lines === 1 ? "1 line over" : \`\${fit.lines} lines over\`
    }
    const kind = (x) => (x ? "over" : "fits")`
    expect(
      rawCopy("src/domain/probe.ts", domain).map((f) => f.split(" ").slice(1).join(" ")),
    ).toEqual(['"Fits"', '"1 line over"', '" lines over"'])
    const i18n = `export function stopLine(reached, when): string {
      return reached ? t\`Used up; it resets \${when}.\` : \`Stopped because your Weekly limit is nearly used; it resets \${when}.\`
    }
    export function group(days): Group { return days ? "Last 7 days" : "Today" }`
    expect(
      rawCopy("src/web/i18n/probe.ts", i18n).map((f) => f.split(" ").slice(1).join(" ")),
    ).toEqual(['"Stopped because your Weekly limit is nearly used; it resets "'])
  })

  // Every label, aria-label, title, placeholder, toast and JSX text in the app goes through
  // Lingui, and domain/ returns data rather than words, so the Vietnamese UI shows no English.
  // Product names in SAME_IN_EVERY_LANGUAGE are allowed. Untracked files count too.
  it("has no raw copy in the app or in what domain functions return", () => {
    const files = execFileSync(
      "git",
      [
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "src/web/**/*.tsx",
        "src/web/**/*.ts",
        "src/web/*.tsx",
        "src/domain/**/*.ts",
        "src/domain/*.ts",
      ],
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
