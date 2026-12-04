import { readFileSync } from "node:fs"
import { setTimeout as sleep } from "node:timers/promises"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { PLANS } from "../../domain/coach/plans.ts"
import { UserId } from "../../domain/ids.ts"
import { type Instant, Zone, clockAt, systemClock } from "../../domain/time.ts"
import { captureJob } from "../apply/capture/capture.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { user } from "../db/schema/account.ts"
import { usageLedger } from "../db/schema/coach.ts"
import { userClock } from "../db/schema/core.ts"
import { LineFull } from "../db/user-tx.ts"
import { importCv } from "../paper/import.ts"
import { dispatch } from "../registry/dispatch.ts"
import type {
  CoachTurn,
  ModelClient,
  ModelUsage,
  StructuredCall,
  StructuredReply,
} from "./anthropic.ts"
import { MIN_OUTPUT_TOKENS, meteredCall, minHoldMicros, usageFor } from "./ledger.ts"

let database: Database
beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

/** A Coach turn as `run.ts` sizes it: the Free model, no counted input, 16,000 output tokens. */
const COACH_COST = { model: "claude-sonnet-5-5", input: "", maxTokens: 16_000 }
const USAGE = { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 }
const POST =
  "Lumière is hiring a Junior Product Designer in Ho Chi Minh City. Apply by 2026-12-20. ".repeat(8)

/** A real-priced model that counts its calls. `reply` decides what each structured call answers. */
function countingModel(reply: (call: StructuredCall) => StructuredReply) {
  const calls: string[] = []
  const model: ModelClient = {
    runtime: "fake",
    async structured(call) {
      calls.push(call.purpose)
      return reply(call)
    },
    async coachTurn() {
      calls.push("coach")
      return { ok: false, model: "claude-sonnet-5-5", reason: "unavailable", usage: null }
    },
  }
  return { model, calls }
}

const fields = (): StructuredReply => ({
  ok: true,
  model: "claude-haiku-5-5",
  output: {
    role: { value: "Junior Product Designer", evidence: "Junior Product Designer" },
    company: { value: "Lumière", evidence: "Lumière" },
    deadline: { value: "2026-12-20", evidence: "2026-12-20" },
  },
  usage: USAGE,
})

const unparseable = (): StructuredReply => ({
  ok: false,
  model: "claude-sonnet-5-5",
  reason: "unparseable",
  usage: USAGE,
})

const oldCv = () => ({
  importId: crypto.randomUUID(),
  name: "old-cv.pdf",
  mediaType: "application/pdf" as const,
  bytes: new Uint8Array(
    readFileSync(new URL("../../../tests/fixtures/import/old-cv.pdf", import.meta.url)),
  ),
})

async function ledgerRows(userId: UserId) {
  return database.db.select().from(usageLedger).where(eq(usageLedger.userId, userId))
}

const newPerson = () => UserId.parse(crypto.randomUUID())

describe("every model call writes one ledger row and a replay calls nothing", () => {
  it("a repeated capture id returns the stored fields without calling the model again", async () => {
    const userId = newPerson()
    const { model, calls } = countingModel(fields)
    const input = { captureId: crypto.randomUUID(), text: POST }
    const first = await captureJob({ db: database.db, model }, userId, input)
    const again = await captureJob({ db: database.db, model }, userId, input)

    expect(calls).toEqual(["capture"])
    expect(again).toEqual(first)
    const rows = await ledgerRows(userId)
    expect(rows.map((r) => r.purpose)).toEqual(["capture"])
    expect(rows[0]?.costMicros).toBeGreaterThan(0)
  })

  it("a repeated import id whose call failed fails again without a second call", async () => {
    const userId = newPerson()
    const { model, calls } = countingModel(unparseable)
    const file = oldCv()
    expect((await importCv({ db: database.db, model }, userId, file)).kind).toBe("failed")
    expect((await importCv({ db: database.db, model }, userId, file)).kind).toBe("failed")

    expect(calls).toEqual(["import"])
    expect((await ledgerRows(userId)).map((r) => r.purpose)).toEqual(["import"])
  })

  it("a Coach turn replayed by its id returns the stored reply and its events", async () => {
    const userId = newPerson()
    const reply: CoachTurn = {
      ok: true,
      model: "claude-sonnet-5-5",
      content: [{ type: "text", text: "Here is your plan." }],
      toolUses: [],
      usage: USAGE,
    }
    const value = { reply, events: [{ t: "text", delta: "Here is your plan." }] }
    let invoked = 0
    const meta = {
      id: crypto.randomUUID(),
      userId,
      purpose: "coach" as const,
      now: systemClock().now,
      cost: COACH_COST,
    }
    const invoke = async () => {
      invoked++
      return { model: reply.model, usage: reply.usage, value }
    }
    const first = await meteredCall(database.db, meta, invoke, (s) => s as typeof value)
    const second = await meteredCall(database.db, meta, invoke, (s) => s as typeof value)

    expect(first.kind).toBe("called")
    expect(second).toEqual({ kind: "replayed", value })
    expect(invoked).toBe(1)
    expect(await ledgerRows(userId)).toHaveLength(1)
  })
})

describe("the Weekly limit is checked on the server before any model call", () => {
  it("refuses capture, import and a Coach turn without calling the model", async () => {
    const userId = newPerson()
    await database.db.insert(usageLedger).values({
      id: crypto.randomUUID(),
      userId,
      purpose: "coach",
      model: "claude-sonnet-5-5",
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 10_000_000,
    })
    const { model, calls } = countingModel(fields)
    const db = database.db

    const captured = await captureJob({ db, model }, userId, {
      captureId: crypto.randomUUID(),
      text: POST,
    })
    const imported = await importCv({ db, model }, userId, oldCv())
    const turn = await meteredCall(
      db,
      {
        id: crypto.randomUUID(),
        userId,
        purpose: "coach",
        now: systemClock().now,
        cost: COACH_COST,
      },
      async () => {
        calls.push("coach")
        return { model: "claude-sonnet-5-5", usage: USAGE, value: null }
      },
      () => null,
    )

    expect(captured.status).toBe("limit_reached")
    expect(imported.kind).toBe("limit_reached")
    expect(turn.kind).toBe("limit_reached")
    expect(calls).toEqual([])
    expect(await ledgerRows(userId)).toHaveLength(1)
  })
})

const LIMIT = PLANS.free.weeklyLimitMicros
const CEILING = PLANS.free.perRunCeilingMicros

async function spend(userId: UserId, micros: number, at?: Date) {
  await database.db.insert(usageLedger).values({
    id: crypto.randomUUID(),
    userId,
    purpose: "coach",
    model: "claude-sonnet-5-5",
    inputTokens: 0,
    outputTokens: 0,
    costMicros: micros,
    ...(at && { createdAt: at }),
  })
}

async function spent(userId: UserId) {
  return (await ledgerRows(userId)).reduce((sum, row) => sum + row.costMicros, 0)
}

async function holdsOf(userId: UserId) {
  const [clock] = await database.db
    .select({ holds: userClock.limitHolds })
    .from(userClock)
    .where(eq(userClock.userId, userId))
  return clock?.holds ?? {}
}

/**
 * What a model that spends its whole grant bills: the prompt allowance and every input byte at the
 * cache-write price, plus every output token it was allowed.
 */
const greedyUsage = (input: string, maxTokens: number): ModelUsage => ({
  inputTokens: 0,
  outputTokens: maxTokens,
  cacheReadTokens: 0,
  cacheWriteTokens: new TextEncoder().encode(input).length + 16 * 1024,
})

/** Spends `usage`, writing no more output tokens than the call allows. */
const within = (usage: ModelUsage, maxTokens: number): ModelUsage => ({
  ...usage,
  outputTokens: Math.min(usage.outputTokens, maxTokens),
})

/**
 * A model that takes a moment to answer, so parallel calls overlap, and costs `usage` each time,
 * or stops at the call's `maxTokens` when `usage` writes more.
 */
function slowModel(name: string, usage: ModelUsage) {
  const counted = countingModel((call) => {
    const spent = within(usage, call.maxTokens)
    if (spent.outputTokens < usage.outputTokens) {
      return { ok: false, model: name, reason: "max_tokens", usage: spent }
    }
    return call.purpose === "import"
      ? { ...unparseable(), model: name, usage: spent }
      : { ...fields(), model: name, usage: spent }
  })
  const model: ModelClient = {
    ...counted.model,
    async structured(call) {
      await sleep(5)
      return counted.model.structured(call)
    },
  }
  return { model, calls: counted.calls }
}

describe("the Weekly limit holds when many calls start at once", () => {
  const coachUsage = {
    inputTokens: 5_000,
    outputTokens: 3_000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  }
  const importUsage = {
    inputTokens: 8_000,
    outputTokens: 6_000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  }
  const captureUsage = {
    inputTokens: 1_000,
    outputTokens: 2_000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  }

  async function race(
    n: number,
    start: (userId: UserId) => Promise<unknown>,
    calls: () => number,
    killed?: "live" | "lapsed",
  ) {
    const userId = newPerson()
    await spend(userId, LIMIT * 0.99)
    if (killed) {
      // A call killed mid-flight leaves its hold until its lease ends: a live capture's, or a
      // Coach turn's whose lease has lapsed.
      const hold =
        killed === "live"
          ? { micros: 3_135, until: "2999-01-01T00:00:00.000Z" }
          : { micros: CEILING, until: "2000-01-01T00:00:00.000Z" }
      await database.db.insert(userClock).values({ userId, limitHolds: { killed: hold } })
    }
    const settled = await Promise.allSettled(Array.from({ length: n }, () => start(userId)))
    // Past MAX_IN_LINE waiting writes a call is refused before it holds anything.
    for (const s of settled) if (s.status === "rejected") expect(s.reason).toBeInstanceOf(LineFull)
    const total = await spent(userId)
    expect(total).toBeLessThanOrEqual(LIMIT + CEILING)
    expect(calls()).toBeGreaterThan(0)
    expect(await holdsOf(userId)).toEqual(
      killed === "live" ? { killed: { micros: 3_135, until: "2999-01-01T00:00:00.000Z" } } : {},
    )
    return { total, calls: calls() }
  }

  describe.each([
    [30, undefined],
    [100, undefined],
    [30, "live"],
    [100, "lapsed"],
  ] as const)("%i parallel calls at 99%, killed call: %s", (n, killed) => {
    it("coach: turns stay within the limit plus one per-run ceiling", async () => {
      let calls = 0
      const turn = (userId: UserId) =>
        meteredCall(
          database.db,
          {
            id: crypto.randomUUID(),
            userId,
            purpose: "coach",
            now: systemClock().now,
            cost: COACH_COST,
          },
          async (grant) => {
            calls++
            await sleep(5)
            const usage = within(coachUsage, grant.maxTokens)
            return {
              model: "claude-sonnet-5-5",
              usage,
              value: null,
              stoppedAtMaxTokens: usage.outputTokens < coachUsage.outputTokens,
            }
          },
          () => null,
        )
      // The first turn holds the whole ceiling; the 5,000 µ$ left can't pay for another.
      expect((await race(n, turn, () => calls, killed)).calls).toBe(1)
    }, 60_000)

    it("capture: captures stay within the limit plus one per-run ceiling", async () => {
      const { model, calls } = slowModel("claude-haiku-5-5", captureUsage)
      await race(
        n,
        (userId) =>
          captureJob({ db: database.db, model }, userId, {
            captureId: crypto.randomUUID(),
            text: POST,
          }),
        () => calls.length,
        killed,
      )
    }, 60_000)

    it("import: imports stay within the limit plus one per-run ceiling", async () => {
      const { model, calls } = slowModel("claude-sonnet-5-5", importUsage)
      const result = await race(
        n,
        (userId) => importCv({ db: database.db, model }, userId, oldCv()),
        () => calls.length,
        killed,
      )
      expect(result.calls).toBe(1)
    }, 60_000)
  })

  describe.each([30, 100])(
    "%i parallel calls at 99% by a model that spends its whole grant",
    (n) => {
      const greedy = (name: string) => {
        const counted = countingModel((call) => ({
          ok: false,
          model: name,
          reason: "max_tokens",
          usage: greedyUsage(call.document, call.maxTokens),
        }))
        const model: ModelClient = {
          ...counted.model,
          async structured(call) {
            await sleep(5)
            return counted.model.structured(call)
          },
        }
        return { model, calls: counted.calls }
      }

      it("coach: turns stay within the limit plus one per-run ceiling", async () => {
        let calls = 0
        const turn = (userId: UserId) =>
          meteredCall(
            database.db,
            {
              id: crypto.randomUUID(),
              userId,
              purpose: "coach",
              now: systemClock().now,
              cost: COACH_COST,
            },
            async (grant) => {
              calls++
              await sleep(5)
              const usage = greedyUsage("", grant.maxTokens)
              return { model: "claude-sonnet-5-5", usage, value: null, stoppedAtMaxTokens: true }
            },
            () => null,
          )
        await race(n, turn, () => calls)
      }, 60_000)

      it("capture: captures stay within the limit plus one per-run ceiling", async () => {
        const { model, calls } = greedy("claude-haiku-5-5")
        await race(
          n,
          (userId) =>
            captureJob({ db: database.db, model }, userId, {
              captureId: crypto.randomUUID(),
              text: POST,
            }),
          () => calls.length,
        )
      }, 60_000)

      it("import: imports stay within the limit plus one per-run ceiling", async () => {
        const { model, calls } = greedy("claude-sonnet-5-5")
        await race(
          n,
          (userId) => importCv({ db: database.db, model }, userId, oldCv()),
          () => calls.length,
        )
      }, 60_000)
    },
  )

  it("a call that fails or spends nothing gives its hold back", async () => {
    const userId = newPerson()
    await spend(userId, LIMIT * 0.99)
    const meta = () => ({
      id: crypto.randomUUID(),
      userId,
      purpose: "coach" as const,
      now: systemClock().now,
      cost: COACH_COST,
    })
    await expect(
      meteredCall(
        database.db,
        meta(),
        () => Promise.reject(new Error("socket hang up")),
        () => null,
      ),
    ).rejects.toThrow("socket hang up")
    const unreachable = await meteredCall(
      database.db,
      meta(),
      async () => ({ model: "claude-sonnet-5-5", usage: null, value: null }),
      () => null,
    )
    expect(unreachable.kind).toBe("called")
    expect(await holdsOf(userId)).toEqual({})
    const next = await meteredCall(
      database.db,
      meta(),
      async () => ({ model: "claude-sonnet-5-5", usage: coachUsage, value: null }),
      () => null,
    )
    expect(next.kind).toBe("called")
  })
})

describe("calls in flight never refuse a person far below the limit", () => {
  const coachUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }

  const coachTurn = (userId: UserId, answer: () => Promise<void>) =>
    meteredCall(
      database.db,
      {
        id: crypto.randomUUID(),
        userId,
        purpose: "coach",
        now: systemClock().now,
        cost: COACH_COST,
      },
      async () => {
        await answer()
        return { model: "claude-sonnet-5-5", usage: coachUsage, value: null }
      },
      () => null,
    )

  /** Starts `count` Coach turns that keep streaming until the returned function ends them. */
  async function streaming(userId: UserId, count: number) {
    const done = Promise.withResolvers<void>()
    const allStarted = Promise.withResolvers<void>()
    let started = 0
    const turns = Array.from({ length: count }, () =>
      coachTurn(userId, () => {
        started++
        if (started === count) allStarted.resolve()
        return done.promise
      }),
    )
    await allStarted.promise
    return async () => {
      done.resolve()
      return Promise.all(turns)
    }
  }

  const capture = (userId: UserId) =>
    captureJob({ db: database.db, model: countingModel(fields).model }, userId, {
      captureId: crypto.randomUUID(),
      text: POST,
    })
  const importing = (userId: UserId) =>
    importCv({ db: database.db, model: countingModel(unparseable).model }, userId, oldCv())

  /** Each purpose's call, reduced to whether it reached the model. */
  const starts = {
    capture: async (userId: UserId) => (await capture(userId)).status !== "limit_reached",
    import: async (userId: UserId) => (await importing(userId)).kind !== "limit_reached",
    coach: async (userId: UserId) => (await coachTurn(userId, async () => {})).kind === "called",
  }

  describe.each(["capture", "import", "coach"] as const)("%s", (purpose) => {
    it("starts at 71% with one Coach reply streaming", async () => {
      const userId = newPerson()
      await spend(userId, LIMIT * 0.71)
      const end = await streaming(userId, 1)
      // 355,000 spent + 150,000 held leaves 145,000 of room, more than any smallest call.
      expect(await starts[purpose](userId)).toBe(true)
      await end()
      expect(await holdsOf(userId)).toEqual({})
    })

    it("starts at 10% with three Coach replies streaming", async () => {
      const userId = newPerson()
      await spend(userId, LIMIT * 0.1)
      const end = await streaming(userId, 3)
      expect(await starts[purpose](userId)).toBe(true)
      await end()
      expect(await holdsOf(userId)).toEqual({})
    })
  })

  it("refuses a call once the room can't pay for its smallest useful call", async () => {
    const userId = newPerson()
    await spend(userId, LIMIT * 0.9)
    const end = await streaming(userId, 1)
    // 450,000 spent + 150,000 held leaves 50,000, under a Coach turn's 51,200.
    expect((await coachTurn(userId, async () => {})).kind).toBe("limit_reached")
    expect((await capture(userId)).status).not.toBe("limit_reached")
    await end()
    expect((await coachTurn(userId, async () => {})).kind).toBe("called")
  })

  it("a hold left by a killed call refuses a Coach turn at 90% until its lease ends", async () => {
    const userId = newPerson()
    await spend(userId, LIMIT * 0.9)
    await database.db.insert(userClock).values({
      userId,
      limitHolds: { killed: { micros: CEILING, until: "2999-01-01T00:00:00.000Z" } },
    })
    expect((await capture(userId)).status).not.toBe("limit_reached")
    expect((await coachTurn(userId, async () => {})).kind).toBe("limit_reached")
    await database.db
      .update(userClock)
      .set({ limitHolds: { killed: { micros: CEILING, until: "2000-01-01T00:00:00.000Z" } } })
      .where(eq(userClock.userId, userId))
    expect((await coachTurn(userId, async () => {})).kind).toBe("called")
    expect(await holdsOf(userId)).toEqual({})
  })
})

describe("a call started with a small hold stops at that hold", () => {
  it("sizes the smallest useful call per purpose from the model prices", () => {
    expect(MIN_OUTPUT_TOKENS).toEqual({ capture: 256, import: 4_000, coach: 1_024 })
    expect(minHoldMicros("capture", "claude-haiku-5-5")).toBe(2_176)
    expect(minHoldMicros("import", "claude-sonnet-5-5")).toBe(80_960)
    expect(minHoldMicros("coach", "claude-sonnet-5-5")).toBe(51_200)
    // Opus 5.5 is sized at the dearer Opus 4.8 a server-side fallback may answer with.
    expect(minHoldMicros("coach", "claude-opus-5-5")).toBe(128_000)
  })

  it("a turn a dearer fallback model answers costs no more than its hold", async () => {
    const userId = await nearlyFull(140_000)
    const turn = await meteredCall(
      database.db,
      {
        id: crypto.randomUUID(),
        userId,
        purpose: "coach",
        now: systemClock().now,
        cost: { model: "claude-opus-5-5", input: "", maxTokens: 16_000 },
      },
      async (grant) => ({
        model: "claude-opus-4-8",
        usage: greedyUsage("", grant.maxTokens),
        value: null,
        stoppedAtMaxTokens: true,
      }),
      () => null,
    )
    expect(turn.kind).toBe("limit_reached")
    expect((await spent(userId)) - LIMIT * 0.99).toBeLessThanOrEqual(140_000)
  })

  it("a call with room to spare still asks only for what one per-run ceiling pays for", async () => {
    const asked: number[] = []
    await meteredCall(
      database.db,
      {
        id: crypto.randomUUID(),
        userId: newPerson(),
        purpose: "coach",
        now: systemClock().now,
        cost: COACH_COST,
      },
      async (grant) => {
        asked.push(grant.maxTokens)
        return { model: "claude-sonnet-5-5", usage: USAGE, value: null }
      },
      () => null,
    )
    // 150,000 µ$ less 40,960 for the prompt pays for 10,904 of the 16,000 tokens asked.
    expect(asked).toEqual([10_904])
  })

  it("an import too long for one per-run ceiling is too long, not the Weekly limit", async () => {
    const turn = await meteredCall(
      database.db,
      {
        id: crypto.randomUUID(),
        userId: newPerson(),
        purpose: "import",
        now: systemClock().now,
        cost: { model: "claude-sonnet-5-5", input: "x".repeat(60_000), maxTokens: 16_000 },
      },
      async () => ({ model: "claude-sonnet-5-5", usage: USAGE, value: null }),
      () => null,
    )
    expect(turn.kind).toBe("too_large")
  })

  /** At 99%, the room is 155,000 less the hold left by a killed call. */
  async function nearlyFull(roomMicros: number) {
    const userId = newPerson()
    await spend(userId, LIMIT * 0.99)
    await database.db.insert(userClock).values({
      userId,
      limitHolds: {
        killed: {
          micros: LIMIT + CEILING - LIMIT * 0.99 - roomMicros,
          until: "2999-01-01T00:00:00.000Z",
        },
      },
    })
    return userId
  }

  it("a Coach turn holds only the room, writes what it pays for, and stops with the Weekly limit", async () => {
    const userId = await nearlyFull(60_000)
    const id = crypto.randomUUID()
    const asked: number[] = []
    const turn = () =>
      meteredCall(
        database.db,
        { id, userId, purpose: "coach", now: systemClock().now, cost: COACH_COST },
        async (grant) => {
          asked.push(grant.maxTokens)
          const usage = { ...USAGE, outputTokens: grant.maxTokens }
          return { model: "claude-sonnet-5-5", usage, value: "partial", stoppedAtMaxTokens: true }
        },
        (stored) => (typeof stored === "string" ? stored : null),
      )
    const first = await turn()
    // 60,000 µ$ less 40,960 for the prompt pays for 1,904 tokens at 10 µ$ each.
    expect(asked).toEqual([1_904])
    expect(first).toMatchObject({ kind: "limit_reached" })
    const row = (await ledgerRows(userId)).find((r) => r.id === id)
    expect(row?.costMicros).toBe(2_000 + 19_040)
    expect(row?.costMicros).toBeLessThanOrEqual(60_000)
    expect(Object.keys(await holdsOf(userId))).toEqual(["killed"])
    // A replay reports the limit again and calls nothing.
    expect(await turn()).toEqual(first)
    expect(asked).toHaveLength(1)
  })

  it("an import that stops at a small hold reports the Weekly limit, not a failed import", async () => {
    const userId = await nearlyFull(100_000)
    const { model, calls } = slowModel("claude-sonnet-5-5", {
      inputTokens: 8_000,
      outputTokens: 12_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    })
    expect((await importCv({ db: database.db, model }, userId, oldCv())).kind).toBe("limit_reached")
    expect(calls).toEqual(["import"])
    expect(await spent(userId)).toBeLessThanOrEqual(LIMIT * 0.99 + 100_000)
  })

  it("a capture that fits its hold still fills its fields", async () => {
    const userId = await nearlyFull(2_500)
    const { model } = slowModel("claude-haiku-5-5", {
      inputTokens: 1_000,
      outputTokens: 200,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    })
    const captured = await captureJob({ db: database.db, model }, userId, {
      captureId: crypto.randomUUID(),
      text: POST,
    })
    expect(captured.status).toBe("filled")
  })

  it("refuses when the room is below the smallest useful call", async () => {
    const userId = await nearlyFull(51_199)
    const turn = await meteredCall(
      database.db,
      {
        id: crypto.randomUUID(),
        userId,
        purpose: "coach",
        now: systemClock().now,
        cost: COACH_COST,
      },
      async () => ({ model: "claude-sonnet-5-5", usage: USAGE, value: null }),
      () => null,
    )
    expect(turn.kind).toBe("limit_reached")
  })
})

describe("a time-zone change takes effect at the next week boundary", () => {
  const hcm = Zone.parse("Asia/Ho_Chi_Minh")
  // Kiritimati (UTC+14) reaches Monday 07:00 at Sunday 17:00 UTC, seven hours before HCM does.
  const kiritimati = Zone.parse("Pacific/Kiritimati")
  const at = (iso: string) => iso as Instant
  // HCM's week: Monday 30 November 07:00 to Monday 7 December 07:00 (00:00 UTC).
  const wednesday = at("2026-12-02T05:00:00.000Z")
  const sundayNight = at("2026-12-06T18:00:00.000Z")
  const mondayHcm = at("2026-12-07T00:00:00.000Z")

  async function person() {
    const userId = newPerson()
    await database.db.insert(user).values({
      id: userId,
      name: "Linh Nguyen",
      email: `${userId}@example.test`,
      timeZone: hcm,
    })
    await database.db.insert(userClock).values({ userId })
    return userId
  }

  const moveTo = (userId: UserId, zone: Zone, now: Instant) =>
    dispatch(
      database.db,
      "prefs.set",
      { commandId: crypto.randomUUID(), input: { timeZone: zone } },
      { kind: "person", userId },
      clockAt(now, hcm),
    )

  const call = (userId: UserId, now: Instant) =>
    meteredCall(
      database.db,
      {
        id: crypto.randomUUID(),
        userId,
        purpose: "capture",
        now,
        cost: { model: "claude-haiku-5-5", input: "", maxTokens: 2_000 },
      },
      async () => ({ model: "claude-haiku-5-5", usage: null, value: null }),
      () => null,
    )

  it("keeps the old week's spend and boundary until Monday 07:00 in the old zone", async () => {
    const userId = await person()
    expect((await call(userId, wednesday)).kind).toBe("called")
    await spend(userId, LIMIT, new Date(wednesday))

    expect((await moveTo(userId, kiritimati, sundayNight)).ok).toBe(true)
    const [stored] = await database.db.select().from(userClock).where(eq(userClock.userId, userId))
    expect(stored?.limitZone).toBe(hcm)

    const late = await usageFor(database.db, userId, sundayNight)
    expect(late).toMatchObject({ usedMicros: LIMIT, reached: true, resetsAt: mondayHcm })
    expect(await call(userId, sundayNight)).toEqual({
      kind: "limit_reached",
      resetsAt: mondayHcm,
      reached: true,
    })

    // At the old boundary the new zone takes over, up to the first Monday 07:00 in Kiritimati at
    // least seven days later.
    const fresh = await usageFor(database.db, userId, mondayHcm)
    expect(fresh).toMatchObject({
      usedMicros: 0,
      reached: false,
      resetsAt: "2026-12-20T17:00:00.000Z",
    })
    expect((await call(userId, mondayHcm)).kind).toBe("called")
    const [next] = await database.db.select().from(userClock).where(eq(userClock.userId, userId))
    expect(next?.limitZone).toBe(kiritimati)
  })

  it("pins the old week at the zone change even when no call stored it", async () => {
    const userId = await person()
    await spend(userId, LIMIT, new Date(wednesday))
    expect((await moveTo(userId, kiritimati, sundayNight)).ok).toBe(true)
    expect(await call(userId, sundayNight)).toEqual({
      kind: "limit_reached",
      resetsAt: mondayHcm,
      reached: true,
    })
  })

  it("gives no second fresh limit fifteen hours later when a person moves west", async () => {
    const la = Zone.parse("America/Los_Angeles")
    const userId = await person()
    await spend(userId, LIMIT, new Date(wednesday))
    expect((await moveTo(userId, la, sundayNight)).ok).toBe(true)

    const fresh = await usageFor(database.db, userId, mondayHcm)
    expect(fresh).toMatchObject({ usedMicros: 0, resetsAt: "2026-12-14T15:00:00.000Z" })
    await spend(userId, LIMIT, new Date("2026-12-07T00:10:00.000Z"))
    // LA's Monday 07:00 is 15:00 UTC the same day. It must not start another week.
    const laMonday = at("2026-12-07T15:01:00.000Z")
    expect(await usageFor(database.db, userId, laMonday)).toMatchObject({
      usedMicros: LIMIT,
      reached: true,
      resetsAt: "2026-12-14T15:00:00.000Z",
    })
    expect(await call(userId, laMonday)).toEqual({
      kind: "limit_reached",
      resetsAt: "2026-12-14T15:00:00.000Z",
      reached: true,
    })
  })
})
