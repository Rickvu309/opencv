import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { foldForSearch } from "../../../domain/text.ts"
import type { ModelClient, StructuredCall } from "../../coach/anthropic.ts"
import { fakeClient } from "../../coach/fake.ts"
import {
  CAPTURE_MODEL,
  EXTRACT_SCHEMA,
  ModelOutput,
  extractJobFields,
  guardExtraction,
  postText,
} from "./extract.ts"

const FIXTURES = new URL("../../../../tests/fixtures/job-posts/", import.meta.url)
type Label = { role: string[]; company: string[] | null; deadline: string | null }
const labels = JSON.parse(readFileSync(new URL("labels.json", FIXTURES), "utf8")) as Record<
  string,
  Label
>
const recorded = JSON.parse(readFileSync(new URL("recorded.json", FIXTURES), "utf8")) as {
  posts: Record<string, { model: string; output: unknown }>
}
const ids = Object.keys(recorded.posts)
const post = (id: string) => readFileSync(new URL(`posts/${id}.txt`, FIXTURES), "utf8")
const folded = (s: string | null) => (s ? foldForSearch(s).replace(/\s+/g, " ").trim() : null)

/** Replays the model answer G4 recorded for whichever post the call carries. */
function replay(): ModelClient & { calls: StructuredCall[] } {
  const calls: StructuredCall[] = []
  return {
    runtime: "fake",
    coachTurn: (call) => fakeClient().coachTurn(call),
    calls,
    async structured(call) {
      calls.push(call)
      const id = ids.find((i) => call.document === postText(post(i)))
      if (!id) throw new Error("no recorded answer for this text")
      return {
        ok: true,
        model: CAPTURE_MODEL,
        output: recorded.posts[id]?.output,
        usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
      }
    },
  }
}

describe("extractJobFields on the G4 set", () => {
  it("has all 40 recorded answers from Claude Haiku 5.5", () => {
    expect(ids).toHaveLength(40)
    for (const id of ids) expect(recorded.posts[id]?.model).toBe(CAPTURE_MODEL)
  })

  it("never invents a deadline and keeps every written one", async () => {
    const model = replay()
    let written = 0
    for (const id of ids) {
      const { fields } = await extractJobFields(model, post(id))
      const label = labels[id]
      if (!label) throw new Error(`no label for ${id}`)
      if (label.deadline === null) expect(fields.deadline, id).toBeNull()
      else {
        written += 1
        expect(fields.deadline, id).toBe(label.deadline)
      }
    }
    expect(written).toBe(16)
  })

  it("gets role and company right in at least 36 of 40", async () => {
    const model = replay()
    let right = 0
    for (const id of ids) {
      const { fields } = await extractJobFields(model, post(id))
      const label = labels[id] as Label
      const role = label.role.some((r) => folded(fields.role)?.includes(folded(r) ?? "") ?? false)
      const company =
        label.company === null
          ? fields.company === null
          : label.company.some((c) => folded(fields.company) === folded(c))
      if (role && company) right += 1
    }
    expect(right).toBeGreaterThanOrEqual(36)
  })

  it("asks Claude Haiku 5.5 with the strict G4 schema and the post as the document", async () => {
    const model = replay()
    await extractJobFields(model, post("careerviet-01"))
    expect(model.calls[0]).toMatchObject({
      purpose: "capture",
      model: CAPTURE_MODEL,
      schema: EXTRACT_SCHEMA,
    })
    expect(model.calls[0]?.system).toMatch(/recruiter or headhunter/)
  })
})

describe("guardExtraction", () => {
  const text = "Marketing intern at Lumière. Hạn nộp: 05/12/2026. Posted 01/11/2026."
  const output = (deadline: { value: string | null; evidence: string | null }) =>
    ModelOutput.parse({
      role: { value: "Marketing intern", evidence: "Marketing intern" },
      company: { value: "Lumière", evidence: "Lumière" },
      deadline,
    })

  it("keeps a deadline whose date is written in its evidence", () => {
    expect(
      guardExtraction(output({ value: "2026-12-05", evidence: "Hạn nộp: 05/12/2026" }), text),
    ).toEqual({ role: "Marketing intern", company: "Lumière", deadline: "2026-12-05" })
  })

  it("drops a deadline the text does not state", () => {
    for (const deadline of [
      { value: "2026-12-05", evidence: "Hết hạn sau 3 ngày" },
      { value: "2026-12-06", evidence: "Hạn nộp: 05/12/2026" },
      { value: "2026-05-12", evidence: "Hạn nộp: 05/12/2026" },
      { value: "next Friday", evidence: "Hạn nộp: 05/12/2026" },
      { value: "2026-12-05", evidence: null },
    ]) {
      expect(guardExtraction(output(deadline), text).deadline, JSON.stringify(deadline)).toBeNull()
    }
  })

  it("drops a role or company that its evidence does not contain", () => {
    const fields = guardExtraction(
      ModelOutput.parse({
        role: { value: "Senior designer", evidence: "Brand intern" },
        company: { value: "Lotus Bank", evidence: "Kite Studio" },
        deadline: { value: null, evidence: null },
      }),
      "Brand intern at Kite Studio",
    )
    expect(fields).toEqual({ role: null, company: null, deadline: null })
  })

  it("keeps a value written with other accents or decomposed marks in the post", () => {
    const fields = guardExtraction(
      ModelOutput.parse({
        role: { value: "Thực tập sinh", evidence: "Thực tập sinh thiết kế" },
        company: { value: "Lumière", evidence: "Lumière" },
        deadline: { value: null, evidence: null },
      }),
      "Tuyển Thực tập sinh thiết kế tại Lumière".normalize("NFD"),
    )
    expect(fields).toMatchObject({ role: "Thực tập sinh", company: "Lumière" })
  })

  it("drops a role or company whose evidence is not in the text", () => {
    const fields = guardExtraction(
      ModelOutput.parse({
        role: { value: "Brand intern", evidence: "Brand intern" },
        company: { value: "Kite Studio", evidence: null },
        deadline: { value: null, evidence: null },
      }),
      text,
    )
    expect(fields).toEqual({ role: null, company: null, deadline: null })
  })
})

describe("extractJobFields with the fake runtime", () => {
  it("fills labelled fields from pasted text and quotes them", async () => {
    const { fields, reply } = await extractJobFields(
      fakeClient(),
      "Thực tập sinh Marketing\nCông ty: Lumière\nHạn nộp hồ sơ: 05/12/2026\nMô tả công việc...",
    )
    expect(reply.ok).toBe(true)
    expect(fields).toEqual({
      role: "Thực tập sinh Marketing",
      company: "Lumière",
      deadline: "2026-12-05",
    })
  })

  it("leaves the deadline empty when none is written", async () => {
    const { fields } = await extractJobFields(
      fakeClient(),
      "Brand intern\nKite Studio is hiring.\nExpires in 20 days",
    )
    expect(fields).toEqual({ role: "Brand intern", company: null, deadline: null })
  })

  it("never invents a deadline on the G4 set", async () => {
    for (const id of ids) {
      const { fields } = await extractJobFields(fakeClient(), post(id))
      if (labels[id]?.deadline === null) expect(fields.deadline, id).toBeNull()
    }
  })

  it("ignores an answer that does not match the schema", async () => {
    const broken: ModelClient = {
      runtime: "fake",
      coachTurn: (call) => fakeClient().coachTurn(call),
      async structured() {
        return {
          ok: true,
          model: "fake",
          output: { role: "x" },
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        }
      },
    }
    expect((await extractJobFields(broken, "Role: x")).fields).toEqual({
      role: null,
      company: null,
      deadline: null,
    })
  })
})
