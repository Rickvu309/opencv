import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const KEPT = new URL("./kept/", import.meta.url).pathname

/** Selectors with `:hover` that are not inside `@media (hover: hover)`. */
function stickyHovers(css: string): string[] {
  const found: string[] = []
  const stack: string[] = []
  let buffer = ""
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (ch === "{") {
      const head = buffer.trim()
      if (head.includes(":hover") && !stack.some((s) => s.includes("hover: hover")))
        found.push(head)
      stack.push(head)
      buffer = ""
    } else if (ch === "}") {
      stack.pop()
      buffer = ""
    } else if (ch === ";") {
      buffer = ""
    } else {
      buffer += ch
    }
  }
  return found
}

const cssFiles = readdirSync(KEPT, { recursive: true, encoding: "utf8" }).filter((f) =>
  f.endsWith(".css"),
)

describe("site CSS", () => {
  // A tap on a phone leaves :hover stuck on, which froze the old logo strip (#1586).
  it.each(cssFiles)("%s keeps every :hover inside @media (hover: hover)", (file) => {
    expect(stickyHovers(readFileSync(join(KEPT, file), "utf8"))).toEqual([])
  })

  it("catches a bare :hover", () => {
    expect(stickyHovers(".a:hover { color: red }")).toEqual([".a:hover"])
    expect(stickyHovers("@media (hover: hover) { .a:hover { color: red } }")).toEqual([])
  })
})
