import { describe, expect, it } from "vitest"
import type { RunEvent } from "../../domain/coach/events.ts"
import { withLegacyText } from "./legacy-copy.ts"

describe("withLegacyText, so the image before typed copy reads runs written here", () => {
  it("adds the English label and detail to a Run step and keeps its copy", () => {
    const step: RunEvent = {
      t: "run_step",
      id: "s1",
      copy: { kind: "read_board", jobs: 6 },
      status: "done",
    }
    expect(withLegacyText(step)).toEqual({
      ...step,
      label: "Read your Apply board",
      detail: "6 jobs",
    })
    expect(
      withLegacyText({
        t: "run_step",
        id: "s2",
        copy: { kind: "working", tool: "job_move" },
        status: "active",
      }),
    ).toMatchObject({ label: "Moving a job" })
  })

  it("adds a Proposal's English summary and a Question deadline's detail", () => {
    expect(
      withLegacyText({
        t: "proposal",
        proposalId: "p1",
        copy: { kind: "move_job", job: "Lumière · Marketing intern", to: "applied" },
      }),
    ).toMatchObject({ summary: "Move Lumière · Marketing intern to Applied" })
    const question = withLegacyText({
      t: "question",
      id: "q1",
      prompt: "Which job?",
      options: [
        { id: "job_1", label: "Brand intern", closesIn: 3 },
        { id: "job_2", label: "Designer", closesIn: 0 },
        { id: "option_0", label: "Neither" },
      ],
      allowOther: false,
    })
    expect(question.t === "question" && question.options.map((o) => o.detail)).toEqual([
      "Closes in 3 days",
      "Closes today",
      undefined,
    ])
  })

  it("leaves a fake-runtime step that wrote its own label alone", () => {
    const step: RunEvent = { t: "run_step", id: "s3", label: "Đang đọc", status: "done" }
    expect(withLegacyText(step)).toBe(step)
  })
})
