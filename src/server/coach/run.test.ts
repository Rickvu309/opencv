import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type RunStatus, foldRun, isFinished } from "../../domain/coach/events.ts"
import type { AnyCommand } from "../../domain/change/index.ts"
import { type RunId, type ToolUseId, UserId } from "../../domain/ids.ts"
import { paperCreate } from "../../domain/paper/commands/paper-create.ts"
import { pendingChanges } from "../../domain/paper/ops.ts"
import { cvSchema } from "../../domain/paper/schema.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase, queryRows } from "../db/client.ts"
import { coachRunEvents, coachRuns, usageLedger } from "../db/schema/coach.ts"
import { userClock } from "../db/schema/core.ts"
import { papers } from "../db/schema/paper.ts"
import type { ModelClient } from "./anthropic.ts"
import { undoRun } from "../paper/coach-ops.ts"
import { diskStore } from "./attachments.ts"
import { type ScenarioInput, fakeClient, loadScenarios } from "./fake.ts"
import { firstMessage } from "./prompt.ts"
import {
  type CoachDeps,
  answerQuestion,
  readChat,
  recoverRuns,
  runEvents,
  sendMessage,
  stopRun,
} from "./run.ts"
import { buildCatalog } from "./tools.ts"

let database: Database
const store = diskStore(mkdtempSync(join(tmpdir(), "coach-files-")))

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

/** Each test is its own person, so the one-unfinished-run rule never crosses tests. */
const person = () => UserId.parse(crypto.randomUUID())
const deps = (scenarios?: ScenarioInput[], speed = 0): CoachDeps => ({
  db: database.db,
  model: fakeClient(undefined, { scenarios: [...(scenarios ?? []), ...loadScenarios()], speed }),
  catalog: buildCatalog(),
  store,
})
const send = (d: CoachDeps, userId: UserId, text: string, chatId: string = crypto.randomUUID()) =>
  sendMessage(d, userId, chatId, { messageId: crypto.randomUUID(), text, fileIds: [] })

async function status(runId: string): Promise<RunStatus> {
  const [row] = await database.db
    .select({ status: coachRuns.status })
    .from(coachRuns)
    .where(eq(coachRuns.id, runId))
  if (!row) throw new Error("no run")
  return row.status
}

async function until(runId: string, done: (s: RunStatus) => boolean, ms = 5_000) {
  const end = Date.now() + ms
  for (;;) {
    const s = await status(runId)
    if (done(s)) return s
    if (Date.now() > end) throw new Error(`run still ${s}`)
    await new Promise((r) => setTimeout(r, 20))
  }
}

const view = async (runId: string) => foldRun(await runEvents(database.db, runId))

async function count(table: string, where = sql`true`) {
  const [row] = await queryRows<{ n: number }>(
    database.db,
    sql`select count(*)::int as n from ${sql.identifier(table)} where ${where}`,
  )
  return row?.n ?? 0
}

describe("a Coach run", () => {
  it("plays the Lumière scenario to a finished reply with an artifact and follow-ups", async () => {
    const res = await send(deps(), person(), "Tailor my CV for the Lumière marketing intern role.")
    if (res.kind !== "started") throw new Error(res.kind)
    expect(await until(res.runId, isFinished)).toBe("done")
    const shown = await view(res.runId)
    expect(shown.text).toBe(
      "Done. I rewrote 3 bullets to match what Lumière asks for and moved your TikTok result to the top. It still fits on one page.",
    )
    expect(shown.followUps).toEqual([
      "Write a cover letter for Lumière",
      "Prep me for the interview",
    ])
    expect(shown.artifacts).toMatchObject([{ changes: 3, fits: true }])
    expect(shown.steps.map((s) => s.status)).toEqual(["done", "done", "done", "done"])
    expect(shown.end).toMatchObject({ kind: "done", reason: "finished" })
    const seqs = (await runEvents(database.db, res.runId)).map((e) => e.seq)
    expect(seqs).toEqual(seqs.map((_, i) => i))
  })

  it("stops mid-run within 2 seconds and keeps the partial reply", async () => {
    const slow: ScenarioInput = {
      name: "slow",
      match: ["Write me a long plan."],
      turns: [
        {
          script: [{ text: "Here is the first part. " }, { waitMs: 30_000, text: "Never shown." }],
        },
      ],
    }
    const d = deps([slow], 1)
    const res = await send(d, person(), "Write me a long plan.")
    if (res.kind !== "started") throw new Error(res.kind)
    const end = Date.now() + 5_000
    while ((await view(res.runId)).text !== "Here is the first part. " && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 20))
    }
    const stoppedAt = Date.now()
    expect(await stopRun(d, (await owner(res.runId)) as UserId, res.runId)).toBe(true)
    expect(await until(res.runId, isFinished, 2_000)).toBe("cancelled")
    expect(Date.now() - stoppedAt).toBeLessThan(2_000)
    const shown = await view(res.runId)
    expect(shown.text).toBe("Here is the first part. ")
    expect(shown.end).toMatchObject({ kind: "done", reason: "stopped" })
  })

  it("sees a Stop set on another replica on its next tick", async () => {
    const slow: ScenarioInput = {
      name: "slow-elsewhere",
      match: ["Write me a longer plan."],
      turns: [{ script: [{ waitMs: 30_000, text: "Never shown." }] }],
    }
    const res = await send(deps([slow], 1), person(), "Write me a longer plan.")
    if (res.kind !== "started") throw new Error(res.kind)
    await until(res.runId, (s) => s === "running")
    await database.db
      .update(coachRuns)
      .set({ cancelRequested: true })
      .where(eq(coachRuns.id, res.runId))
    expect(await until(res.runId, isFinished, 2_000)).toBe("cancelled")
  })

  it("sends a tool error back to the model and still finishes", async () => {
    const broken: ScenarioInput = {
      name: "broken",
      match: ["Read job 999."],
      turns: [
        {
          tools: [
            { name: "read_job", input: { jobNumber: 999 } },
            { name: "no_such_tool", input: {} },
          ],
        },
        { script: [{ text: "That job is not on your board." }] },
      ],
    }
    const res = await send(deps([broken]), person(), "Read job 999.")
    if (res.kind !== "started") throw new Error(res.kind)
    expect(await until(res.runId, isFinished)).toBe("done")
    const [run] = await database.db.select().from(coachRuns).where(eq(coachRuns.id, res.runId))
    const results = (run?.transcript[2]?.content ?? []) as { is_error?: boolean }[]
    expect(results.map((r) => r.is_error)).toEqual([true, true])
    expect((await view(res.runId)).text).toBe("That job is not on your board.")
  })

  it("refuses a send over the Weekly limit and creates no run", async () => {
    const userId = person()
    await database.db.insert(usageLedger).values({
      id: crypto.randomUUID(),
      userId,
      purpose: "coach",
      model: "fake",
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 500_000,
    })
    const res = await send(deps(), userId, "Plan my week.")
    expect(res.kind).toBe("limit_reached")
    expect(await count("coach_runs", sql`user_id = ${userId}`)).toBe(0)
    expect(await count("coach_messages", sql`user_id = ${userId}`)).toBe(0)
  })

  describe("started with a small hold", () => {
    /** At 80% with a killed Coach turn's hold live, 100,000 µ$ of room is left for this run. */
    async function nearLimit() {
      const userId = person()
      await database.db.insert(usageLedger).values({
        id: crypto.randomUUID(),
        userId,
        purpose: "coach",
        model: "fake",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 400_000,
      })
      await database.db.insert(userClock).values({
        userId,
        limitHolds: { killed: { micros: 150_000, until: "2999-01-01T00:00:00.000Z" } },
      })
      return userId
    }

    /** A real-priced model that streams one sentence, then stops or finishes. */
    function sentenceModel(stop: "max_tokens" | "end_turn"): { deps: CoachDeps; asked: number[] } {
      const asked: number[] = []
      const model: ModelClient = {
        runtime: "fake",
        async structured() {
          return { ok: false, model: "fake", reason: "unavailable", usage: null }
        },
        async coachTurn(call) {
          asked.push(call.maxTokens)
          call.onText("Here is the first part. ")
          const usage = {
            inputTokens: 1_000,
            outputTokens: stop === "max_tokens" ? call.maxTokens : 200,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          }
          if (stop === "max_tokens") {
            return { ok: false, model: "claude-sonnet-5-5", reason: "max_tokens", usage }
          }
          const content = [{ type: "text", text: "Here is the first part. " }]
          return { ok: true, model: "claude-sonnet-5-5", content, toolUses: [], usage }
        },
      }
      return { deps: { ...deps(), model }, asked }
    }

    it("stops at its hold with the Weekly limit and keeps the partial reply", async () => {
      const userId = await nearLimit()
      const { deps: d, asked } = sentenceModel("max_tokens")
      const res = await send(d, userId, "Write me a long plan.")
      if (res.kind !== "started") throw new Error(res.kind)
      expect(await until(res.runId, isFinished)).toBe("limit_reached")
      // 100,000 µ$ less 40,960 for the prompt pays for 5,904 tokens.
      expect(asked).toEqual([5_904])
      const shown = await view(res.runId)
      expect(shown.text).toBe("Here is the first part. ")
      expect(shown.end).toMatchObject({ kind: "done", reason: "limit" })
      const [run] = await database.db.select().from(coachRuns).where(eq(coachRuns.id, res.runId))
      expect(run?.costMicros).toBe(2_000 + 59_040)
    })

    it("ends at the Weekly limit without calling when the room can't pay for one turn", async () => {
      // 93% spent and a reply streaming in another tab leave 35,000 µ$, under a turn's 51,200.
      const userId = person()
      await database.db.insert(usageLedger).values({
        id: crypto.randomUUID(),
        userId,
        purpose: "coach",
        model: "fake",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 465_000,
      })
      await database.db.insert(userClock).values({
        userId,
        limitHolds: { streaming: { micros: 150_000, until: "2999-01-01T00:00:00.000Z" } },
      })
      const { deps: d, asked } = sentenceModel("max_tokens")
      const res = await send(d, userId, "Write me a long plan.")
      if (res.kind !== "started") throw new Error(res.kind)
      expect(await until(res.runId, isFinished)).toBe("limit_reached")
      expect(asked).toEqual([])
      expect((await view(res.runId)).end).toMatchObject({ kind: "done", reason: "limit" })
    })

    it("asks only for the tokens one ceiling pays for, and ends at the cap when it uses them", async () => {
      const userId = person()
      const { deps: d, asked } = sentenceModel("max_tokens")
      const res = await send(d, userId, "Write me a long plan.")
      if (res.kind !== "started") throw new Error(res.kind)
      expect(await until(res.runId, isFinished)).toBe("limit_reached")
      // 150,000 µ$ less 40,960 for the prompt pays for 10,904 tokens, not the 16,000 asked.
      expect(asked).toEqual([10_904])
      const shown = await view(res.runId)
      expect(shown.text).toBe("Here is the first part. ")
      expect(shown.end).toMatchObject({ kind: "done", reason: "limit" })
      const [run] = await database.db.select().from(coachRuns).where(eq(coachRuns.id, res.runId))
      expect(run?.costMicros).toBeLessThanOrEqual(150_000)
    })

    it("makes the hold the run's ceiling when the reply fits", async () => {
      const userId = await nearLimit()
      const { deps: d } = sentenceModel("end_turn")
      const res = await send(d, userId, "Write me a short plan.")
      if (res.kind !== "started") throw new Error(res.kind)
      expect(await until(res.runId, isFinished)).toBe("done")
      const [run] = await database.db.select().from(coachRuns).where(eq(coachRuns.id, res.runId))
      expect(run?.ceilingMicros).toBe(100_000)
      expect((await view(res.runId)).end).toMatchObject({ kind: "done", reason: "finished" })
    })
  })

  it("resumes after a worker restart without showing the lost turn's text twice", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const text = "Plan my week."
    // What a worker leaves when it dies mid-turn: a running run, a lapsed lease, half a reply.
    await database.db.insert(coachRuns).values({
      id: runId,
      userId,
      chatId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
      status: "running",
      model: "fake",
      ceilingMicros: 150_000,
      zone: "Asia/Ho_Chi_Minh",
      nextSeq: 2,
      transcript: [firstMessage({ clock: systemClock(), earlier: [], fileIds: [], text })],
      leaseUntil: new Date(Date.now() - 1_000),
      startedAt: new Date(),
    })
    await database.db.insert(coachRunEvents).values([
      {
        runId,
        seq: 0,
        turn: 0,
        event: { t: "run_step", id: "think", label: "Reading your message", status: "active" },
      },
      { runId, seq: 1, turn: 0, event: { t: "text", delta: "Here is where I would" } },
    ])
    expect(await recoverRuns(deps())).toBeGreaterThanOrEqual(1)
    expect(await until(runId, isFinished)).toBe("done")
    const shown = await view(runId)
    expect(shown.text).toBe(
      "Here is where I would start: pick the two jobs that close soonest, tailor your CV for the first one, and send it this week.",
    )
    expect(shown.steps).toEqual([{ id: "think", label: "Reading your message", status: "done" }])
    const events = await runEvents(database.db, runId)
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i))
    expect(events[2]?.event).toEqual({ t: "turn_reset", turn: 0 })
  })

  it("writes once when a tool call is replayed with the same toolUseId", async () => {
    // No command is a Coach tool until OC-14, so this test exposes paper.create for its length.
    const command = paperCreate as unknown as { coach: AnyCommand["coach"] }
    const never = command.coach
    command.coach = { tool: "derive", describe: "Create a Paper.", policy: () => "auto" }
    try {
      const tool = buildCatalog([paperCreate as unknown as AnyCommand]).get("paper_create")
      if (!tool) throw new Error("no paper_create tool")
      expect(tool.definition.strict).toBe(true)
      const userId = person()
      const ctx = {
        db: database.db,
        model: fakeClient(),
        userId,
        runId: crypto.randomUUID() as RunId,
        toolUseId: "toolu_replayed" as ToolUseId,
        clock: systemClock(),
      }
      const first = await tool.run(ctx, { kind: "cv", title: "Coach copy" })
      const again = await tool.run(ctx, { kind: "cv", title: "Coach copy" })
      expect(first).not.toHaveProperty("isError")
      expect(again).toEqual(first)
      expect(await count("papers", sql`user_id = ${userId}`)).toBe(1)
      expect(await count("receipts", sql`user_id = ${userId}`)).toBe(1)
    } finally {
      command.coach = never
    }
  })

  it("waits on a Question and goes on with the answer", async () => {
    const userId = person()
    const d = deps()
    const res = await send(d, userId, "Tailor my CV for my next application.")
    if (res.kind !== "started") throw new Error(res.kind)
    expect(await until(res.runId, (s) => s === "awaiting")).toBe("awaiting")
    const question = (await view(res.runId)).question
    expect(question?.prompt).toBe("Which job in Maybe? should I tailor it for?")
    if (!question) return
    expect(
      await answerQuestion(d, userId, res.runId, { questionId: question.id, text: "Nami Labs" }),
    ).toBe(true)
    expect(await until(res.runId, isFinished)).toBe("done")
    const shown = await view(res.runId)
    expect(shown.question).toBeNull()
    expect(shown.text).toMatch(
      /^Got it: Nami Labs\. I'll tailor a copy, so your CV stays as it is\./,
    )
  })

  it("queues a message sent while a run works and starts it when that run ends", async () => {
    const userId = person()
    const d = deps()
    const chatId = crypto.randomUUID()
    const first = await send(d, userId, "Tailor my CV for my next application.", chatId)
    if (first.kind !== "started") throw new Error(first.kind)
    expect(await send(d, userId, "Plan my week.", chatId)).toEqual({ kind: "queued" })
    await until(first.runId, (s) => s === "awaiting")
    await stopRun(d, userId, first.runId)
    const end = Date.now() + 5_000
    let chat = await readChat(database.db, userId, chatId)
    while (chat?.items[1]?.run?.status !== "done" && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 20))
      chat = await readChat(database.db, userId, chatId)
    }
    expect(chat?.items.map((i) => i.run?.status)).toEqual(["cancelled", "done"])
  })
})

async function owner(runId: string) {
  const [row] = await database.db
    .select({ userId: coachRuns.userId })
    .from(coachRuns)
    .where(eq(coachRuns.id, runId))
  return row?.userId
}

describe("the Coach changing a Paper", () => {
  const t = (text: string) => [{ type: "text", text }]
  const item = (id: string, text: string) => ({
    type: "listItem",
    attrs: { id },
    content: [{ type: "paragraph", attrs: { id: `${id}p` }, content: t(text) }],
  })
  const cv = {
    type: "doc",
    content: [
      {
        type: "header",
        attrs: { id: "h" },
        content: [
          { type: "name", attrs: { id: "n" }, content: t("Linh Nguyen") },
          { type: "contact", attrs: { id: "c" }, content: t("Ho Chi Minh City") },
        ],
      },
      {
        type: "section",
        attrs: { id: "s", kind: "experience" },
        content: [
          { type: "sectionTitle", attrs: { id: "st" }, content: t("EXPERIENCE") },
          {
            type: "entry",
            attrs: { id: "e1" },
            content: [
              { type: "entryTitle", attrs: { id: "e1t" }, content: t("Marketing Intern") },
              { type: "entryDate", attrs: { id: "e1d" }, content: t("2025") },
              {
                type: "list",
                attrs: { id: "l1" },
                content: [
                  item("b1", "Ran 12 social campaigns across Facebook and TikTok."),
                  item("b2", "Wrote three short videos a week for TikTok."),
                  item("b3", "Grew TikTok followers by 38% in four months."),
                ],
              },
            ],
          },
          {
            type: "entry",
            attrs: { id: "e2" },
            content: [
              { type: "entryTitle", attrs: { id: "e2t" }, content: t("Content Lead") },
              { type: "entryDate", attrs: { id: "e2d" }, content: t("2024") },
              {
                type: "list",
                attrs: { id: "l2" },
                content: [item("b4", "Helped with the club newsletter every week.")],
              },
            ],
          },
        ],
      },
    ],
  }

  it("asks to check the CV, shows three struck and 3 inserted, and Undo changes restores it", async () => {
    const userId = person()
    const paperId = crypto.randomUUID()
    await database.db.insert(papers).values({
      id: paperId,
      userId,
      kind: "cv",
      title: "Junior Marketing CV",
      doc: cv as never,
      version: 1,
    })
    const res = await send(deps(), userId, "Check my CV for the Lumière marketing intern role.")
    if (res.kind !== "started") throw new Error(res.kind)
    expect(await until(res.runId, isFinished)).toBe("done")

    const [row] = await database.db.select().from(papers).where(eq(papers.id, paperId))
    const doc = cvSchema.nodeFromJSON(row!.doc)
    const marked = (name: string) => {
      const out: string[] = []
      doc.descendants((n) => {
        if (n.isText && n.marks.some((m) => m.type.name === name)) out.push(n.text ?? "")
        return true
      })
      return out
    }
    expect(marked("deletion")).toContain("three")
    expect(marked("insertion")).toContain("3")
    expect(pendingChanges(doc)).toHaveLength(3)
    const run = await view(res.runId)
    expect(run.artifacts).toEqual([
      { t: "artifact", paperId, title: "Junior Marketing CV", changes: 3, fits: null },
    ])

    const undone = await undoRun(database.db, userId, res.runId as RunId, systemClock())
    expect(undone).toEqual({ ok: true, value: { undone: 3, alreadyResolved: 0 } })
    const [after] = await database.db.select().from(papers).where(eq(papers.id, paperId))
    expect(cvSchema.nodeFromJSON(after!.doc).eq(cvSchema.nodeFromJSON(cv))).toBe(true)
  })
})
