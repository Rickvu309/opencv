import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import type { Instant, Zone } from "../../domain/time.ts"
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

describe("runStopLine, under a reply that stopped at its cap", () => {
  const zone = "Asia/Ho_Chi_Minh" as Zone
  const resetsAt = "2026-12-07T00:00:00.000Z" as Instant
  // Free: 500,000 µ$ a week, 150,000 µ$ a run.
  const roomForARun = {
    plan: "free",
    usedMicros: 150_000,
    limitMicros: 500_000,
    reached: false,
    resetsAt,
  } as const
  const lessThanARun = { ...roomForARun, usedMicros: 400_000 }

  it("says the reply used what one reply can when the week has room for another", async () => {
    const { runStopLine } = await import("./coach.ts")
    expect(runStopLine(roomForARun, zone)).toBe(
      "This reply reached the most one reply can use. Send another message to continue.",
    )
    expect(runStopLine({ ...roomForARun, usedMicros: 350_000 }, zone)).toMatch(/^This reply/)
  })

  it("names the Weekly limit and its reset when the week can't pay for another run", async () => {
    const { runStopLine } = await import("./coach.ts")
    expect(runStopLine(lessThanARun, zone)).toBe(
      "Stopped because your Weekly limit is nearly used; it resets Monday at 7:00.",
    )
    expect(runStopLine({ ...lessThanARun, usedMicros: 500_000, reached: true }, zone)).toBe(
      "Stopped because your Weekly limit is used up; it resets Monday at 7:00.",
    )
    // Pro's per-run ceiling is 450,000 µ$, so 400,000 µ$ of room is not a full run there.
    expect(
      runStopLine(
        { ...roomForARun, plan: "pro", usedMicros: 1_100_000, limitMicros: 1_500_000 },
        zone,
      ),
    ).toMatch(/^Stopped because your Weekly limit is nearly used/)
  })

  it("reads both sentences in Vietnamese from the catalog", async () => {
    const { i18n } = await import("@lingui/core")
    const { runStopLine } = await import("./coach.ts")
    const { weekdayName } = await import("./format.ts")
    const { messages } = await import("./locales/vi/messages.po")
    i18n.loadAndActivate({ locale: "vi", messages })
    try {
      expect(runStopLine(roomForARun, zone)).toBe(
        "Câu trả lời này đã dùng hết mức tối đa cho một câu trả lời. Hãy gửi tin nhắn khác để tiếp tục.",
      )
      const monday = weekdayName(1, "long")
      expect(runStopLine(lessThanARun, zone)).toBe(
        `Đã dừng vì hạn mức tuần của bạn sắp hết; hạn mức đặt lại vào ${monday} lúc 7:00.`,
      )
      expect(runStopLine({ ...lessThanARun, usedMicros: 500_000, reached: true }, zone)).toBe(
        `Đã dừng vì hạn mức tuần của bạn đã hết; hạn mức đặt lại vào ${monday} lúc 7:00.`,
      )
    } finally {
      i18n.activate("en")
    }
  })
})
