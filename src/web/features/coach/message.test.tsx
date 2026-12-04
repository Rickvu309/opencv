// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test } from "vitest"
import type { RunView } from "../../../domain/coach/events.ts"
import type { Instant, Zone } from "../../../domain/time.ts"
import { limitStopLine } from "../../i18n/coach.ts"
import { RunReply } from "./message.tsx"

afterEach(cleanup)

const stoppedAtLimit: RunView = {
  steps: [],
  text: "Here is the first part. ",
  artifacts: [],
  question: null,
  answers: [],
  proposals: [],
  followUps: [],
  costMicros: 61_040,
  end: { kind: "done", workedMs: 4_000, reason: "limit" },
  lastSeq: 3,
}

describe("RunReply", () => {
  test("a Run its hold stopped below the limit says why and when the limit resets", () => {
    const line = limitStopLine(
      "2026-12-07T00:00:00.000Z" as Instant,
      "Asia/Ho_Chi_Minh" as Zone,
      false,
    )
    expect(line).toBe("Stopped because your Weekly limit is nearly used; it resets Monday at 7:00.")
    render(
      <RunReply
        view={stoppedAtLimit}
        startedAt={"2026-12-03T10:00:00.000Z" as Instant}
        limitLine={line}
      />,
    )
    expect(screen.getByText("Here is the first part.", { exact: false })).toBeTruthy()
    expect(screen.getByText(line)).toBeTruthy()
  })
})
