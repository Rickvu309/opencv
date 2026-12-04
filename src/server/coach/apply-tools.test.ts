import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type RunStatus, foldRun, isFinished } from "../../domain/coach/events.ts"
import { type RunId, type ToolUseId, UserId } from "../../domain/ids.ts"
import { columnsOf } from "../../domain/apply/order.ts"
import { STAGE } from "../../domain/apply/stages.ts"
import { systemClock } from "../../domain/time.ts"
import { readBoard } from "../apply/read.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { jobs } from "../db/schema/apply.ts"
import { coachProposals, coachRuns } from "../db/schema/coach.ts"
import { receipts } from "../db/schema/core.ts"
import { papers } from "../db/schema/paper.ts"
import { undoRun, undoneRuns } from "../paper/coach-ops.ts"
import { dispatch } from "../registry/dispatch.ts"
import { diskStore } from "./attachments.ts"
import { fakeClient, loadScenarios } from "./fake.ts"
import { decideProposal } from "./proposals.ts"
import { type CoachDeps, answerQuestion, readChat, runEvents, sendMessage } from "./run.ts"
import { MAX_STRICT_TOOLS, type ToolContext, buildCatalog } from "./tools.ts"

let database: Database
beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

const catalog = buildCatalog()
const clock = systemClock()
const person = () => UserId.parse(crypto.randomUUID())

/** One Coach tool call, as a run makes it. */
function call(userId: UserId, runId: string, toolUseId: string, name: string, input: unknown) {
  const tool = catalog.get(name)
  if (!tool) throw new Error(`no tool ${name}`)
  const ctx: ToolContext = {
    db: database.db,
    model: fakeClient(),
    userId,
    runId: runId as RunId,
    toolUseId: toolUseId as ToolUseId,
    clock,
  }
  return tool.run(ctx, input)
}

async function addJobs(userId: UserId, roles: readonly string[]): Promise<string[]> {
  const res = await dispatch(
    database.db,
    "job.add",
    {
      commandId: crypto.randomUUID(),
      input: {
        jobs: roles.map((role) => ({ role, company: "Lumière", deadline: null, url: null })),
      },
    },
    { kind: "person", userId },
    clock,
  )
  if (!res.ok) throw new Error(res.error.code)
  return (res.value.response.result as { jobIds: string[] }).jobIds
}

async function job(id: string) {
  const [row] = await database.db.select().from(jobs).where(eq(jobs.id, id))
  if (!row) throw new Error("no job")
  return row
}

const moveTo = (to: string, extra: object = {}) => ({ entry: { to, ...extra } })
const applied = moveTo(STAGE.applied, {
  application: { appliedOn: clock.today, sentPaperId: null },
})

describe("the Coach's Apply tools", () => {
  it("come from the command list, strict, within the API's limit, with no delete tool", () => {
    const strict = [...catalog.values()].filter((t) => t.definition.strict)
    expect(strict.map((t) => t.definition.name).sort()).toEqual([
      "delete_block",
      "insert_block",
      "job_add",
      "job_linkCv",
      "job_move",
      "move_block",
      "paper_duplicate",
      "replace_text",
    ])
    expect(strict.length).toBeLessThanOrEqual(MAX_STRICT_TOOLS)
    expect(catalog.has("job_delete")).toBe(false)
    expect(catalog.has("job_edit")).toBe(false)
  })

  it("runs an auto move at once, as the Coach's run", async () => {
    const userId = person()
    const [jobId] = await addJobs(userId, ["Marketing intern"])
    const out = await call(userId, crypto.randomUUID(), "tu_1", "job_move", {
      jobId,
      ...moveTo(STAGE.not_now),
    })
    expect(out).toMatchObject({ kind: "result", step: { kind: "job_moved", to: "not_now" } })
    expect((await job(jobId!)).stage).toBe(STAGE.not_now)
  })

  it("turns a move to Applied into a Proposal that writes nothing until Approve", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const [jobId] = await addJobs(userId, ["Marketing intern"])
    const before = await job(jobId!)
    const out = await call(userId, runId, "tu_1", "job_move", { jobId, ...applied })
    if (out.kind !== "proposal") throw new Error(out.kind)
    expect(out.copy).toEqual({ kind: "move_job", job: "Lumière · Marketing intern", to: "applied" })
    const again = await call(userId, runId, "tu_1", "job_move", { jobId, ...applied })
    expect(again).toEqual(out)
    const [row] = await database.db
      .select()
      .from(coachProposals)
      .where(eq(coachProposals.id, out.proposalId))
    expect(row?.expect).toEqual([{ id: jobId, version: before.version }])
    expect((await job(jobId!)).stage).toBe(STAGE.maybe)

    const approved = await decideProposal(database.db, userId, out.proposalId, "approve", clock)
    expect(approved).toEqual({ status: "approved" })
    expect((await job(jobId!)).stage).toBe(STAGE.applied)
    expect(await decideProposal(database.db, userId, out.proposalId, "approve", clock)).toEqual({
      status: "approved",
    })
    const written = await database.db
      .select({ runId: receipts.runId })
      .from(receipts)
      .where(and(eq(receipts.userId, userId), eq(receipts.command, "job.move")))
    expect(written).toEqual([{ runId }])
  })

  it("leaves the job as it is on Deny", async () => {
    const userId = person()
    const [jobId] = await addJobs(userId, ["Sales intern"])
    const out = await call(userId, crypto.randomUUID(), "tu_1", "job_move", {
      jobId,
      ...moveTo(STAGE.closed, { reason: null }),
    })
    if (out.kind !== "proposal") throw new Error(out.kind)
    expect(await decideProposal(database.db, userId, out.proposalId, "deny", clock)).toEqual({
      status: "denied",
    })
    expect(await decideProposal(database.db, userId, out.proposalId, "approve", clock)).toEqual({
      status: "denied",
    })
    expect((await job(jobId!)).stage).toBe(STAGE.maybe)
  })

  it("refuses a Proposal as out of date once the person moved the job by hand", async () => {
    const userId = person()
    const [jobId] = await addJobs(userId, ["Brand intern"])
    const out = await call(userId, crypto.randomUUID(), "tu_1", "job_move", { jobId, ...applied })
    if (out.kind !== "proposal") throw new Error(out.kind)
    await dispatch(
      database.db,
      "job.move",
      { commandId: crypto.randomUUID(), input: { jobId, ...moveTo(STAGE.interview) } },
      { kind: "person", userId },
      clock,
    )
    const stale = await decideProposal(database.db, userId, out.proposalId, "approve", clock)
    expect(stale).toMatchObject({ status: "stale", refusal: { code: "out_of_date" } })
    expect((await job(jobId!)).stage).toBe(STAGE.interview)
  })

  it("never touches another person's job", async () => {
    const owner = person()
    const [jobId] = await addJobs(owner, ["Teller trainee"])
    const stranger = person()
    const moved = await call(stranger, crypto.randomUUID(), "tu_1", "job_move", {
      jobId,
      ...moveTo(STAGE.not_now),
    })
    expect(moved).toMatchObject({ kind: "result", isError: true })
    const proposed = await call(stranger, crypto.randomUUID(), "tu_2", "job_move", {
      jobId,
      ...applied,
    })
    expect(proposed).toMatchObject({ kind: "result", isError: true })
    expect((await job(jobId!)).stage).toBe(STAGE.maybe)
    const theirs = await call(owner, crypto.randomUUID(), "tu_3", "job_move", {
      jobId,
      ...applied,
    })
    if (theirs.kind !== "proposal") throw new Error(theirs.kind)
    expect(await decideProposal(database.db, stranger, theirs.proposalId, "approve", clock)).toBe(
      null,
    )
  })

  it("refuses a Coach call to a command whose policy is never", async () => {
    const userId = person()
    const [jobId] = await addJobs(userId, ["Data intern"])
    const coach = {
      kind: "coach",
      userId,
      runId: crypto.randomUUID() as RunId,
      toolUseId: "tu_1" as ToolUseId,
    } as const
    const res = await dispatch(
      database.db,
      "job.delete",
      { commandId: crypto.randomUUID(), input: { jobId } },
      coach,
      clock,
    )
    expect(res).toEqual({ ok: false, error: { code: "forbidden", reason: "coach_never" } })
    expect((await job(jobId!)).deletedAt).toBeNull()
  })

  it("adds a plan's 10 jobs as one receipt, and one undo retires them all", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const roles = Array.from({ length: 10 }, (_, i) => `Intern ${i + 1}`)
    const input = {
      jobs: roles.map((role) => ({ role, company: "Nami Labs", deadline: null, url: null })),
    }
    await call(userId, runId, "tu_1", "job_add", input)
    await call(userId, runId, "tu_1", "job_add", input)
    const board = await readBoard(database.db, userId)
    expect(board.cards.filter((c) => c.stage === STAGE.maybe)).toHaveLength(10)
    const written = await database.db
      .select()
      .from(receipts)
      .where(and(eq(receipts.userId, userId), eq(receipts.runId, runId)))
    expect(written).toHaveLength(1)
    expect(await undoRun(database.db, userId, runId as RunId, clock)).toEqual({
      ok: true,
      value: { undone: 1, alreadyResolved: 0 },
    })
    const live = await database.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.userId, userId), isNull(jobs.deletedAt)))
    expect(live).toHaveLength(0)
  })

  it("expires the run's waiting Proposal on Undo changes, so a late Approve moves nothing", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const [nami, lumiere] = await addJobs(userId, ["Content intern", "Marketing intern"])
    await call(userId, runId, "tu_1", "job_move", { jobId: nami, ...moveTo(STAGE.not_now) })
    const out = await call(userId, runId, "tu_2", "job_move", { jobId: lumiere, ...applied })
    if (out.kind !== "proposal") throw new Error(out.kind)

    expect(await undoRun(database.db, userId, runId as RunId, clock)).toEqual({
      ok: true,
      value: { undone: 1, alreadyResolved: 0 },
    })
    expect(await decideProposal(database.db, userId, out.proposalId, "approve", clock)).toEqual({
      status: "expired",
    })
    expect((await job(lumiere!)).stage).toBe(STAGE.maybe)
    expect((await job(nami!)).stage).toBe(STAGE.maybe)
    expect(await undoneRuns(database.db, userId, [runId])).toEqual(new Set([runId]))
  })

  it("approves one Proposal before Undo changes and refuses the other after", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const [first, second] = await addJobs(userId, ["Sales intern", "Design intern"])
    const one = await call(userId, runId, "tu_1", "job_move", { jobId: first, ...applied })
    const two = await call(userId, runId, "tu_2", "job_move", { jobId: second, ...applied })
    if (one.kind !== "proposal" || two.kind !== "proposal") throw new Error("no proposal")
    await decideProposal(database.db, userId, one.proposalId, "approve", clock)
    expect((await job(first!)).stage).toBe(STAGE.applied)

    expect(await undoRun(database.db, userId, runId as RunId, clock)).toEqual({
      ok: true,
      value: { undone: 1, alreadyResolved: 0 },
    })
    expect((await job(first!)).stage).toBe(STAGE.maybe)
    expect(await decideProposal(database.db, userId, two.proposalId, "approve", clock)).toEqual({
      status: "expired",
    })
    expect(await decideProposal(database.db, userId, one.proposalId, "approve", clock)).toEqual({
      status: "approved",
    })
    expect((await job(second!)).stage).toBe(STAGE.maybe)
    const statuses = await database.db
      .select({ id: coachProposals.id, status: coachProposals.status })
      .from(coachProposals)
      .where(eq(coachProposals.runId, runId))
    expect(Object.fromEntries(statuses.map((r) => [r.id, r.status]))).toEqual({
      [one.proposalId]: "approved",
      [two.proposalId]: "expired",
    })
  })

  it("replays a retried Undo changes, and runs a later one as its own undo", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const [first, second] = await addJobs(userId, ["Brand intern", "Events intern"])
    await call(userId, runId, "tu_1", "job_move", { jobId: first, ...moveTo(STAGE.not_now) })
    const undoOnce = { ok: true, value: { undone: 1, alreadyResolved: 0 } }
    expect(await undoRun(database.db, userId, runId as RunId, clock)).toEqual(undoOnce)
    expect(await undoRun(database.db, userId, runId as RunId, clock)).toEqual(undoOnce)
    const undos = () =>
      database.db
        .select({ id: receipts.id })
        .from(receipts)
        .where(and(eq(receipts.userId, userId), eq(receipts.command, "receipt.undo")))
    expect(await undos()).toHaveLength(1)

    await call(userId, runId, "tu_2", "job_move", { jobId: second, ...moveTo(STAGE.not_now) })
    expect(await undoneRuns(database.db, userId, [runId])).toEqual(new Set())
    expect(await undoRun(database.db, userId, runId as RunId, clock)).toEqual(undoOnce)
    expect((await job(second!)).stage).toBe(STAGE.maybe)
    expect((await job(first!)).stage).toBe(STAGE.maybe)
    expect(await undos()).toHaveLength(2)
    expect(await undoneRuns(database.db, userId, [runId])).toEqual(new Set([runId]))
  })

  it("says nothing was undone when the run's change was already undone by hand", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const [jobId] = await addJobs(userId, ["Research intern"])
    await call(userId, runId, "tu_1", "job_move", { jobId, ...moveTo(STAGE.not_now) })
    const [moved] = await database.db
      .select({ id: receipts.id })
      .from(receipts)
      .where(and(eq(receipts.userId, userId), eq(receipts.runId, runId)))
    await dispatch(
      database.db,
      "receipt.undo",
      { commandId: crypto.randomUUID(), input: { receiptId: moved!.id } },
      { kind: "person", userId },
      clock,
    )
    expect(await undoRun(database.db, userId, runId as RunId, clock)).toEqual({
      ok: true,
      value: { undone: 0, alreadyResolved: 0 },
    })
  })

  it("undoes a Coach move after the person added a note, and keeps the note", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const [jobId] = await addJobs(userId, ["Copywriter intern"])
    await call(userId, runId, "tu_1", "job_move", { jobId, ...moveTo(STAGE.not_now) })
    await dispatch(
      database.db,
      "job.edit",
      { commandId: crypto.randomUUID(), input: { jobId, patch: { note: "Ask Hạnh" } } },
      { kind: "person", userId },
      clock,
    )
    const undone = await undoRun(database.db, userId, runId as RunId, clock)
    expect(undone.ok).toBe(true)
    expect(await job(jobId!)).toMatchObject({ stage: STAGE.maybe, note: "Ask Hạnh" })
  })

  it("undoes a run newest first: the copy's change, the link, then the copy itself", async () => {
    const userId = person()
    const runId = crypto.randomUUID()
    const [jobId] = await addJobs(userId, ["Marketing intern"])
    const paperId = crypto.randomUUID()
    const doc = {
      type: "doc",
      content: [
        {
          type: "header",
          attrs: { id: "h" },
          content: [
            { type: "name", attrs: { id: "n" }, content: [{ type: "text", text: "Linh Nguyen" }] },
            {
              type: "contact",
              attrs: { id: "c" },
              content: [{ type: "text", text: "Ho Chi Minh City" }],
            },
          ],
        },
        {
          type: "section",
          attrs: { id: "s", kind: "experience" },
          content: [
            {
              type: "sectionTitle",
              attrs: { id: "st" },
              content: [{ type: "text", text: "EXPERIENCE" }],
            },
            {
              type: "entry",
              attrs: { id: "e" },
              content: [
                {
                  type: "entryTitle",
                  attrs: { id: "et" },
                  content: [{ type: "text", text: "Intern" }],
                },
                {
                  type: "entryDate",
                  attrs: { id: "ed" },
                  content: [{ type: "text", text: "2025" }],
                },
                {
                  type: "list",
                  attrs: { id: "l" },
                  content: [
                    {
                      type: "listItem",
                      attrs: { id: "b" },
                      content: [
                        {
                          type: "paragraph",
                          attrs: { id: "bp" },
                          content: [{ type: "text", text: "Wrote three videos a week." }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }
    await database.db.insert(papers).values({
      id: paperId,
      userId,
      kind: "cv",
      title: "Junior Marketing CV",
      doc: doc as never,
      version: 1,
    })

    const copied = await call(userId, runId, "tu_1", "paper_duplicate", { paperId })
    if (copied.kind !== "result") throw new Error(copied.kind)
    const copyId = (JSON.parse(copied.content) as { paperId: string }).paperId
    await call(userId, runId, "tu_2", "job_linkCv", { jobId, paperId: copyId })
    const read = await call(userId, runId, "tu_3", "read_paper", { paperId: copyId })
    if (read.kind !== "result") throw new Error(read.kind)
    const outline = (JSON.parse(read.content) as { outline: string }).outline
    const blockId = outline.match(/paragraph (\S+): Wrote three/u)?.[1]
    const edit = await call(userId, runId, "tu_4", "replace_text", {
      paperId: copyId,
      blockId,
      expect: "Wrote three videos a week.",
      replace: "Wrote 3 videos a week.",
    })
    expect(edit.kind === "result" && edit.isError ? edit.content : "written").toBe("written")

    const undone = await undoRun(database.db, userId, runId as RunId, clock)
    expect(undone).toEqual({ ok: true, value: { undone: 3, alreadyResolved: 0 } })
    expect((await job(jobId!)).cvPaperId).toBeNull()
    const [copy] = await database.db.select().from(papers).where(eq(papers.id, copyId))
    expect(copy?.deletedAt).not.toBeNull()
    const [original] = await database.db.select().from(papers).where(eq(papers.id, paperId))
    expect(original?.doc).toEqual(doc)
    expect(original?.deletedAt).toBeNull()
  })
})

describe("W2.9 and W5.15 with the fake Coach", () => {
  const store = diskStore(mkdtempSync(join(tmpdir(), "coach-files-")))
  const deps = (): CoachDeps => ({
    db: database.db,
    model: fakeClient(undefined, { scenarios: loadScenarios(), speed: 0 }),
    catalog,
    store,
  })

  async function until(runId: string, done: (s: RunStatus) => boolean) {
    const end = Date.now() + 5_000
    for (;;) {
      const [row] = await database.db
        .select({ status: coachRuns.status })
        .from(coachRuns)
        .where(eq(coachRuns.id, runId))
      if (row && done(row.status)) return row.status
      if (Date.now() > end) throw new Error(`run still ${row?.status}`)
      await new Promise((r) => setTimeout(r, 20))
    }
  }

  it("asks which Maybe? job, and choosing Lumière makes a Tailored copy linked to it", async () => {
    const userId = person()
    const paperId = crypto.randomUUID()
    await database.db.insert(papers).values({
      id: paperId,
      userId,
      kind: "cv",
      title: "Junior Marketing CV",
      doc: { type: "doc", content: [{ type: "paragraph", attrs: { id: "p" } }] } as never,
      version: 1,
    })
    const ids = await addJobs(userId, [
      "Marketing intern",
      "Growth analyst intern",
      "Content intern",
    ])
    const board = await readBoard(database.db, userId)
    const shown = columnsOf(board.cards, clock).maybe.map((c) => `job_${c.number}`)
    const d = deps()
    const chatId = crypto.randomUUID()
    const res = await sendMessage(d, userId, chatId, {
      messageId: crypto.randomUUID(),
      text: "Tailor my CV for my next application.",
      fileIds: [],
    })
    if (res.kind !== "started") throw new Error(res.kind)
    expect(await until(res.runId, (s) => s === "awaiting")).toBe("awaiting")
    const question = foldRun(await runEvents(database.db, res.runId)).question
    expect(question?.options.map((o) => o.id)).toEqual(shown)

    const lumiere = question!.options.find((o) => o.label === "Marketing intern")!
    await answerQuestion(d, userId, res.runId, {
      questionId: question!.id,
      text: lumiere.label,
      optionId: lumiere.id,
    })
    expect(await until(res.runId, isFinished)).toBe("done")
    const linked = (await job(ids[0]!)).cvPaperId
    expect(linked).not.toBeNull()
    expect(linked).not.toBe(paperId)
    const [original] = await database.db.select().from(papers).where(eq(papers.id, paperId))
    expect(original?.title).toBe("Junior Marketing CV")
    const chat = await readChat(database.db, userId, chatId)
    expect(chat?.items[0]?.run?.changed).toBe(true)
  })
})
