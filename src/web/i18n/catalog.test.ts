import { readFileSync } from "node:fs"
import { compileMessage } from "@lingui/message-utils/compileMessage"
import { describe, expect, it } from "vitest"

/** msgid to msgstr, read straight from a PO file. */
function readPo(locale: string): Map<string, string> {
  const text = readFileSync(new URL(`./locales/${locale}/messages.po`, import.meta.url), "utf8")
  const entries = new Map<string, string>()
  const quoted = (block: string) =>
    [...block.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).join("")
  for (const m of text.matchAll(/msgid ((?:".*"\n)+)msgstr ((?:".*"\n?)+)/g)) {
    const id = quoted(m[1] ?? "")
    if (id) entries.set(id, quoted(m[2] ?? ""))
  }
  return entries
}

/** The ICU arguments a message uses, such as `email` or `count`, and whether it uses `#`. */
function argumentsOf(message: string): string[] {
  // A plural branch such as `one {day}` holds text, not an argument.
  const names = [
    ...message.matchAll(/(?<!(?:zero|one|two|few|many|other|=\d+)\s*)\{\s*(\w+)\s*[,}]/g),
  ].map((m) => m[1] ?? "")
  return [...new Set(names), ...(message.includes("#") ? ["#"] : [])].sort()
}

const en = readPo("en")
const vi = readPo("vi")

describe("the Vietnamese catalog", () => {
  it("has every English message", () => {
    expect(en.size).toBeGreaterThan(400)
    expect([...en.keys()].filter((id) => !vi.get(id))).toEqual([])
    expect([...vi.keys()].filter((id) => !en.has(id))).toEqual([])
  })

  it("keeps every placeholder of the English source", () => {
    const mismatched = [...en.keys()].filter(
      (id) => JSON.stringify(argumentsOf(id)) !== JSON.stringify(argumentsOf(vi.get(id) ?? "")),
    )
    expect(mismatched).toEqual([])
  })

  it("compiles every translation as ICU", () => {
    const broken = [...vi].filter(([, message]) => {
      try {
        compileMessage(message)
        return false
      } catch {
        return true
      }
    })
    expect(broken).toEqual([])
  })

  it("keeps the word a person types to delete their account", () => {
    expect(vi.get("Type DELETE to confirm")).toContain("DELETE")
  })
})
