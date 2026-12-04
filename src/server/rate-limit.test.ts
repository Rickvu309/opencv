import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import { concurrencyLimit, slidingWindow } from "./rate-limit.ts"

describe("slidingWindow", () => {
  it("allows max events per key in the window and says when the next one is", () => {
    const take = slidingWindow({ max: 2, windowMs: 1_000 })
    expect(take("a", 0)).toBeNull()
    expect(take("a", 100)).toBeNull()
    expect(take("a", 200)).toBe(1_000)
    expect(take("b", 200)).toBeNull()
    expect(take("a", 1_000)).toBeNull()
  })
})

describe("slidingWindow memory", () => {
  it("drops keys with no event in the last window", () => {
    const limited = slidingWindow({ max: 3, windowMs: 1_000 })
    for (let i = 0; i < 1_000; i++) limited(`198.51.100.${i}`, 0)
    expect(limited.keys()).toBe(1_000)
    expect(limited("203.0.113.9", 1_000)).toBeNull()
    expect(limited.keys()).toBe(1)
  })
})

describe("concurrencyLimit", () => {
  it("runs at most the slots at once, queues the rest and refuses past the queue", async () => {
    let running = 0
    let peak = 0
    const release: (() => void)[] = []
    const app = new Hono().post("/u", concurrencyLimit(2, 1), async (c) => {
      running++
      peak = Math.max(peak, running)
      await new Promise<void>((resolve) => release.push(resolve))
      running--
      return c.text("ok")
    })
    const inFlight = [app.request("/u", { method: "POST" }), app.request("/u", { method: "POST" })]
    const queued = app.request("/u", { method: "POST" })
    const refused = await app.request("/u", { method: "POST" })
    expect(refused.status).toBe(429)
    expect(await refused.json()).toMatchObject({ code: "too_fast" })
    const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
    await settle()
    expect(release.length).toBe(2)
    for (const done of release.splice(0)) done()
    await settle()
    expect(release.length).toBe(1)
    for (const done of release.splice(0)) done()
    expect((await Promise.all([...inFlight, queued])).map((r) => r.status)).toEqual([200, 200, 200])
    expect(peak).toBe(2)
  })
})
