import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { dispatch } from "../registry/dispatch.ts"
import { readBoard, readJob } from "./read.ts"

let database: Database
const userId = UserId.parse("4d5e6f7a-8b9c-4d0e-8f1a-2b3c4d5e6f7a")

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

async function send(name: string, input: unknown) {
  const body = { commandId: crypto.randomUUID() as CommandId, input }
  const res = await dispatch(database.db, name, body, { kind: "person", userId }, systemClock())
  if (!res.ok) throw new Error(`${name}: ${res.error.code}`)
  return res.value.response.result as Record<string, string>
}

async function addJob(draft: Record<string, string | null>) {
  const res = await send("job.add", { jobs: [draft] })
  return (res as unknown as { jobIds: string[] }).jobIds[0] as string
}

describe("job.read", () => {
  it("reads a job by number with its steps, note, CV and activity from receipts", async () => {
    const jobId = await addJob({
      role: "Associate PM intern",
      company: "Orchard Pay",
      deadline: null,
      url: "https://orchardpay.vn/jobs",
    })
    const { paperId } = await send("paper.create", { kind: "cv", title: "PM CV" })
    await send("job.linkCv", { jobId, paperId })
    const number = (await readBoard(database.db, userId)).cards[0]?.number as number
    const before = await readJob(database.db, userId, number)
    const sendStep = before?.job.steps.find((s) => s.template === "send_application")
    await send("step.toggle", { jobId, stepId: sendStep?.id, done: true })
    await send("job.edit", { jobId, patch: { note: "Hỏi chị Hạnh".normalize("NFD") } })
    await send("job.move", {
      jobId,
      entry: { to: "applied", application: { appliedOn: "2026-11-20", sentPaperId: paperId } },
    })
    await send("job.move", { jobId, entry: { to: "interview" } })
    await send("job.setInterview", {
      jobId,
      roundId: null,
      on: "2026-12-03",
      start: "10:00",
      end: "10:45",
      place: "Orchard Pay office, District 1",
      with: "Minh Tran",
    })

    const detail = await readJob(database.db, userId, number)
    expect(detail?.job.note).toBe("Hỏi chị Hạnh".normalize("NFC"))
    expect(detail?.job.steps.find((s) => s.id === sendStep?.id)?.done).toBe(true)
    expect(detail?.job.steps.filter((s) => s.seededFor === "interview")).toHaveLength(2)
    expect(detail?.job.interviews[0]).toMatchObject({
      round: 1,
      endsAt: "2026-12-03T03:45:00.000Z",
      place: "Orchard Pay office, District 1",
      with: "Minh Tran",
    })
    expect(detail?.cv).toMatchObject({ id: paperId, title: "PM CV" })
    expect(detail?.sent).toEqual({ paperId, title: "PM CV" })
    expect(detail?.activity.map((a) => (a.kind === "moved" ? a.to : a.kind))).toEqual([
      "interview",
      "applied",
      "saved",
    ])
    const card = (await readBoard(database.db, userId)).cards[0]
    expect(card?.cv).toEqual({ title: "PM CV" })
  })

  it("finds nothing for another person's number or a deleted job", async () => {
    const jobId = await addJob({
      role: "Teller trainee",
      company: "Lotus Bank",
      deadline: null,
      url: null,
    })
    const card = (await readBoard(database.db, userId)).cards.find((c) => c.id === jobId)
    const stranger = UserId.parse("5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b")
    expect(await readJob(database.db, stranger, card?.number as number)).toBeNull()
    await send("job.delete", { jobId })
    expect(await readJob(database.db, userId, card?.number as number)).toBeNull()
  })
})
