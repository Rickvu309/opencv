import { describe, expect, it } from "vitest"
import { type ScenarioInput, fakeClient, loadScenarios } from "./fake.ts"

/** Time from the call to the turn's first sign of life: an event, text, or the finished reply. */
async function firstSignMs(scenarios: ScenarioInput[] | undefined, text: string): Promise<number> {
  const model = fakeClient(undefined, { scenarios, speed: 1 })
  const controller = new AbortController()
  const start = performance.now()
  let first: number | null = null
  const mark = () => {
    first ??= performance.now() - start
    controller.abort()
  }
  await model.coachTurn({
    model: "fake",
    system: "",
    tools: [],
    messages: [{ role: "user", content: [{ type: "text", text }] }],
    maxTokens: 1_000,
    signal: controller.signal,
    onText: mark,
    onEvent: mark,
  })
  return first ?? performance.now() - start
}

describe("fake Coach first event", () => {
  it("plays the perf probe's scenarios with no scripted wait before the first reply", async () => {
    for (const text of [
      "Tailor my CV for the Lumière marketing intern role.",
      "What should I do first this week?",
      "Viết CV cho tôi.",
    ]) {
      expect(await firstSignMs(undefined, text)).toBeLessThan(50)
    }
  })

  it("waits a scenario's firstEventMs before its first reply", async () => {
    const scenario: ScenarioInput = {
      name: "slow-start",
      match: ["slow start"],
      firstEventMs: 300,
      turns: [{ script: [{ text: "Hello" }] }],
    }
    const ms = await firstSignMs([scenario, ...loadScenarios()], "slow start")
    expect(ms).toBeGreaterThanOrEqual(290)
    expect(ms).toBeLessThan(450)
  })

  it("keeps each scenario's scripted length, so Worked for still reads the same", () => {
    const total = (name: string) =>
      loadScenarios()
        .find((s) => s.name === name)
        ?.turns.flatMap((t) => t.script)
        .reduce((sum, cue) => sum + cue.waitMs, 0)
    expect(total("tailor-lumiere")).toBe(35_800)
    expect(total("ask-job")).toBe(2_800)
    expect(total("default-en")).toBe(1_500)
  })
})
