import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expect, test } from "vitest"
import { SONNER_STYLE_HASHES } from "./security.ts"

test("the CSP style hashes match the stylesheet the installed Sonner injects", () => {
  const source = readFileSync(fileURLToPath(import.meta.resolve("sonner")), "utf8")
  const literal = source.match(/__insertCSS\(("(?:[^"\\]|\\.)*")\)/)?.[1]
  expect(literal, "Sonner no longer injects its CSS through __insertCSS").toBeDefined()
  const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`
  expect(SONNER_STYLE_HASHES).toEqual([hash(""), hash(JSON.parse(literal as string) as string)])
})
