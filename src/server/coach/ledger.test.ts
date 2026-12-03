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
import { importCv } from "../paper/import.ts"
import { dispatch } from "../registry/dispatch.ts"
import type {
  CoachTurn,
  ModelClient,
  ModelUsage,
  StructuredCall,
  StructuredReply,
} from "./anthropic.ts"
import { costMicros, meteredCall, usageFor } from "./ledger.ts"

let database: Database
beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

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
      { id: crypto.randomUUID(), userId, purpose: "coach", now: systemClock().now },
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

/** A model that takes a moment to answer, so parallel calls overlap, and costs `usage` each time. */
function slowModel(name: string, usage: ModelUsage) {
  const counted = countingModel((call) =>
    call.purpose === "import"
      ? { ...unparseable(), model: name, usage }
      : { ...fields(), model: name, usage },
  )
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
    perCall: number,
    start: (userId: UserId, i: number) => Promise<unknown>,
    calls: () => number,
  ) {
    const userId = newPerson()
    await spend(userId, LIMIT * 0.99)
    await Promise.all(Array.from({ length: n }, (_, i) => start(userId, i)))
    const total = await spent(userId)
    expect(total).toBeLessThanOrEqual(LIMIT + CEILING)
    // Past the limit by at most the one call that started under it.
    expect(Math.max(0, total - LIMIT)).toBeLessThanOrEqual(perCall)
    expect(calls()).toBeLessThan(n)
    expect(await holdsOf(userId)).toEqual({})
    return { total, calls: calls() }
  }

  it("coach: 100 parallel turns at 99% run as far as the limit allows", async () => {
    let calls = 0
    const perCall = costMicros("claude-sonnet-5-5", coachUsage)
    const turn = (userId: UserId) =>
      meteredCall(
        database.db,
        { id: crypto.randomUUID(), userId, purpose: "coach", now: systemClock().now },
        async () => {
          calls++
          await sleep(5)
          return { model: "claude-sonnet-5-5", usage: coachUsage, value: null }
        },
        () => null,
      )
    const result = await race(100, perCall, turn, () => calls)
    expect(result.calls).toBe(1)
  })

  it("capture: 100 parallel captures at 99% stay within the limit plus one call", async () => {
    const { model, calls } = slowModel("claude-haiku-5-5", captureUsage)
    const perCall = costMicros("claude-haiku-5-5", captureUsage)
    await race(
      100,
      perCall,
      (userId) =>
        captureJob({ db: database.db, model }, userId, {
          captureId: crypto.randomUUID(),
          text: POST,
        }),
      () => calls.length,
    )
  })

  it("import: 30 parallel imports at 99% stay within the limit plus one call", async () => {
    const { model, calls } = slowModel("claude-sonnet-5-5", importUsage)
    const perCall = costMicros("claude-sonnet-5-5", importUsage)
    const result = await race(
      30,
      perCall,
      (userId) => importCv({ db: database.db, model }, userId, oldCv()),
      () => calls.length,
    )
    expect(result.calls).toBe(1)
  })

  it("a call that fails or spends nothing gives its hold back", async () => {
    const userId = newPerson()
    await spend(userId, LIMIT * 0.99)
    const meta = () => ({
      id: crypto.randomUUID(),
      userId,
      purpose: "coach" as const,
      now: systemClock().now,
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

  it("a hold left by a crash stops counting once its lease ends", async () => {
    const userId = newPerson()
    const call = () =>
      meteredCall(
        database.db,
        { id: crypto.randomUUID(), userId, purpose: "coach", now: systemClock().now },
        async () => ({ model: "claude-sonnet-5-5", usage: null, value: null }),
        () => null,
      )
    await database.db.insert(userClock).values({
      userId,
      limitHolds: { crashed: { micros: LIMIT, until: "2999-01-01T00:00:00.000Z" } },
    })
    expect((await call()).kind).toBe("limit_reached")
    await database.db
      .update(userClock)
      .set({ limitHolds: { crashed: { micros: LIMIT, until: "2000-01-01T00:00:00.000Z" } } })
      .where(eq(userClock.userId, userId))
    expect((await call()).kind).toBe("called")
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
      { id: crypto.randomUUID(), userId, purpose: "capture", now },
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
    expect(await call(userId, sundayNight)).toEqual({ kind: "limit_reached", resetsAt: mondayHcm })

    // At the old boundary the new zone takes over, up to Monday 07:00 in Kiritimati next week.
    const fresh = await usageFor(database.db, userId, mondayHcm)
    expect(fresh).toMatchObject({
      usedMicros: 0,
      reached: false,
      resetsAt: "2026-12-13T17:00:00.000Z",
    })
    expect((await call(userId, mondayHcm)).kind).toBe("called")
    const [next] = await database.db.select().from(userClock).where(eq(userClock.userId, userId))
    expect(next?.limitZone).toBe(kiritimati)
  })

  it("pins the old week at the zone change even when no call stored it", async () => {
    const userId = await person()
    await spend(userId, LIMIT, new Date(wednesday))
    expect((await moveTo(userId, kiritimati, sundayNight)).ok).toBe(true)
    expect(await call(userId, sundayNight)).toEqual({ kind: "limit_reached", resetsAt: mondayHcm })
  })
})
