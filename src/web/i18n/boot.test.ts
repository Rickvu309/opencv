import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { parseAst } from "vite"
import { describe, expect, it } from "vitest"

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"])

function topLevelAwaits(file: string): number {
  const src = readFileSync(file, "utf8")
  let found = 0
  const visit = (node: unknown, inFunction: boolean): void => {
    if (!node || typeof node !== "object") return
    if (Array.isArray(node)) return node.forEach((n) => visit(n, inFunction))
    const type = (node as { type?: unknown }).type
    if (typeof type !== "string") return
    if (
      !inFunction &&
      (type === "AwaitExpression" ||
        (type === "ForOfStatement" && (node as { await?: boolean }).await))
    )
      found++
    const inner = inFunction || FUNCTIONS.has(type)
    for (const [key, value] of Object.entries(node)) if (key !== "parent") visit(value, inner)
  }
  visit(parseAst(src, { lang: file.endsWith("x") ? "tsx" : "ts" }), false)
  return found
}

describe("web boot", () => {
  // A top-level await anywhere in the app makes the bundler split and wrap every module after it,
  // which cost about 11 KB gzip on /apply and /paper/:id (OC-17 perf rule: 15 KB).
  it("has no top-level await in any web module", () => {
    const files = execFileSync(
      "git",
      ["ls-files", "src/web/*.ts", "src/web/*.tsx", "src/web/**/*.ts", "src/web/**/*.tsx"],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter((f) => f && !/\.test\.tsx?$/.test(f))
    const offenders = files.filter((f) => topLevelAwaits(f) > 0)
    expect(offenders).toEqual([])
  })
})
