import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { isFinished } from "../../domain/coach/events.ts"
import { UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { coachRuns } from "../db/schema/coach.ts"
import { diskStore } from "./attachments.ts"
import { fakeClient, loadScenarios } from "./fake.ts"
import { firstMessage } from "./prompt.ts"
import { type CoachDeps, listChats, readChat, sendMessage } from "./run.ts"
import { buildCatalog } from "./tools.ts"

let database: Database
beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

const deps = (): CoachDeps => ({
  db: database.db,
  model: fakeClient(undefined, { scenarios: loadScenarios(), speed: 0 }),
  catalog: buildCatalog(),
  store: diskStore(mkdtempSync(join(tmpdir(), "coach-writing-"))),
})

const textOf = (entry: ReturnType<typeof firstMessage>) =>
  (entry.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n")

describe("Document writing", () => {
  const paper = { id: crypto.randomUUID(), title: "Product intern CV", kind: "cv" }
  const base = { clock: systemClock(), earlier: [], fileIds: [], text: "Help me write my CV" }

  it("tells the Coach to write into the open CV at the chosen length", () => {
    const one = textOf(firstMessage({ ...base, paper, writing: { length: "one-page" } }))
    expect(one).toContain("Document writing is on")
    expect(one).toContain("one page")
    const two = textOf(firstMessage({ ...base, paper, writing: { length: "two-pages" } }))
    expect(two).toContain("two pages")
  })

  it("says nothing about writing when it is off or no Paper is open", () => {
    expect(textOf(firstMessage({ ...base, paper }))).not.toContain("Document writing")
    expect(textOf(firstMessage({ ...base, writing: { length: "one-page" } }))).not.toContain(
      "Document writing",
    )
  })

  it("links a chat to the first CV a message names, and keeps it", async () => {
    const userId = UserId.parse(crypto.randomUUID())
    const chatId = crypto.randomUUID()
    const first = crypto.randomUUID()
    const send = (paperId?: string) =>
      sendMessage(deps(), userId, chatId, {
        messageId: crypto.randomUUID(),
        text: "Tighten my summary",
        fileIds: [],
        ...(paperId ? { context: { paperId } } : {}),
      })
    await send()
    expect((await listChats(database.db, userId))[0]?.paperId).toBeNull()
    await send(first)
    await send(crypto.randomUUID())
    const [chat] = await listChats(database.db, userId)
    expect(chat).toMatchObject({ id: chatId, paperId: first })
    expect((await readChat(database.db, userId, chatId))?.chat.paperId).toBe(first)
    // Let the fake runs end before the database closes.
    for (let i = 0; i < 100; i++) {
      const runs = await database.db
        .select({ status: coachRuns.status })
        .from(coachRuns)
        .where(eq(coachRuns.userId, userId))
      if (runs.length === 3 && runs.every((r) => isFinished(r.status))) break
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  })
})
