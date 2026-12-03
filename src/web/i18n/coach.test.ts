import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { undoneLine } from "./coach.ts"

describe("undoneLine", () => {
  it("counts only what came back, and never claims an undo that did not happen", () => {
    expect(undoneLine(0, 0)).toBe("Nothing left to undo.")
    expect(undoneLine(0, 2)).toBe("Nothing undone. 2 were already kept or undone.")
    expect(undoneLine(1, 0)).toBe("Undid 1 change.")
    expect(undoneLine(3, 1)).toBe("Undid 3 changes. 1 was already kept or undone.")
  })
})

describe("the Coach send-rate wait message", () => {
  const sentences = (text: string) => text.split(/[.!?](?:\s|$)/).filter((s) => s.trim()).length
  it("is one sentence in English and in Vietnamese", async () => {
    const { COACH } = await import("./coach.ts")
    const po = readFileSync(new URL("./locales/vi/messages.po", import.meta.url), "utf8")
    const vi = new RegExp(`msgid ${JSON.stringify(COACH.tooFast)}\\nmsgstr "(.*)"`).exec(po)?.[1]
    expect(sentences(COACH.tooFast)).toBe(1)
    expect(vi).toBeTruthy()
    expect(sentences(vi ?? "")).toBe(1)
  })
})
