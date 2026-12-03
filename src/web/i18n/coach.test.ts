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

describe("Run step and Proposal copy", () => {
  it("comes from the catalog, so the Vietnamese panel shows no English", async () => {
    const { i18n } = await import("@lingui/core")
    const { stepLine, closesInLine } = await import("./coach.ts")
    const { messages } = await import("./locales/vi/messages.po")
    i18n.loadAndActivate({ locale: "vi", messages })
    try {
      expect(stepLine({ kind: "checked_fit", pages: 1 })).toEqual({
        label: "Kiểm tra vẫn vừa một trang",
        detail: "Vừa một trang",
      })
      expect(stepLine({ kind: "jobs_added", count: 3 }).label).toBe(
        "Đã thêm 3 việc làm vào Có thể?",
      )
      expect(stepLine({ kind: "move_job", job: "Lumière", to: "applied" }).label).toMatch(
        /^Chuyển Lumière sang /,
      )
      expect(stepLine({ kind: "working", tool: "read_board" }).label).toBe(
        "Đang đọc bảng Apply của bạn",
      )
      expect(closesInLine(3)).toBe("Đóng sau 3 ngày")
    } finally {
      i18n.activate("en")
    }
  })
})
