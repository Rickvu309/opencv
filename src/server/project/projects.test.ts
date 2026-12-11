import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { coachChats } from "../db/schema/coach.ts"
import { userRead } from "../db/user-tx.ts"
import { dispatch } from "../registry/dispatch.ts"
import { listProjects } from "./projects.ts"

let database: Database
const linh = UserId.parse("5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b")
const other = UserId.parse("6f7a8b9c-0d1e-4f2a-9b3c-4d5e6f7a8b9c")

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

const run = (name: string, input: unknown, userId: UserId = linh) =>
  dispatch(
    database.db,
    name,
    { commandId: crypto.randomUUID() as CommandId, input },
    { kind: "person", userId },
    systemClock(),
  )

async function made(name: string, input: unknown, userId: UserId = linh): Promise<string> {
  const res = await run(name, input, userId)
  if (!res.ok) throw new Error(`${name}: ${res.error.code}`)
  const result = res.value.response.result as { projectId?: string; paperId?: string }
  return (result.projectId ?? result.paperId)!
}

async function chat(userId: UserId, title: string): Promise<string> {
  const id = crypto.randomUUID()
  await database.db.insert(coachChats).values({ id, userId, title })
  return id
}

const projectsOf = (userId: UserId = linh) => listProjects(userRead(database.db, userId))

describe("Projects", () => {
  it("holds CVs and chats by id and lists their current titles", async () => {
    const project = await made("project.create", { name: "  Product roles " })
    const cv = await made("paper.create", { kind: "cv", title: "Product intern CV" })
    const talk = await chat(linh, "Tighten my summary")
    for (const item of [
      { kind: "paper", id: cv },
      { kind: "chat", id: talk },
    ]) {
      expect((await run("project.toggle_item", { projectId: project, item, on: true })).ok).toBe(
        true,
      )
    }
    // Adding again changes nothing.
    await run("project.toggle_item", {
      projectId: project,
      item: { kind: "paper", id: cv },
      on: true,
    })
    await run("paper.rename", { paperId: cv, title: "Product CV" })

    const [view] = (await projectsOf()).filter((p) => p.id === project)
    expect(view).toEqual({
      id: project,
      name: "Product roles",
      items: [
        { kind: "paper", id: cv, title: "Product CV" },
        { kind: "chat", id: talk, title: "Tighten my summary" },
      ],
    })
  })

  it("refuses another person's CV or chat, and hides one person's Projects from the other", async () => {
    const project = await made("project.create", { name: "Marketing roles" })
    const theirCv = await made("paper.create", { kind: "cv" }, other)
    const theirChat = await chat(other, "Their chat")
    for (const item of [
      { kind: "paper", id: theirCv },
      { kind: "chat", id: theirChat },
    ]) {
      const res = await run("project.toggle_item", { projectId: project, item, on: true })
      expect(res.ok).toBe(false)
    }
    expect((await run("project.rename", { projectId: project, name: "Mine" }, other)).ok).toBe(
      false,
    )
    expect((await projectsOf(other)).map((p) => p.id)).not.toContain(project)
  })

  it("drops a deleted CV from its Project, and deleting a Project keeps its CVs", async () => {
    const project = await made("project.create", { name: "Grad school" })
    const cv = await made("paper.create", { kind: "cv", title: "Grad school CV" })
    await run("project.toggle_item", {
      projectId: project,
      item: { kind: "paper", id: cv },
      on: true,
    })
    await run("project.rename", { projectId: project, name: "Grad school 2027" })
    await run("paper.delete", { paperId: cv })
    expect((await projectsOf()).find((p) => p.id === project)).toMatchObject({
      name: "Grad school 2027",
      items: [],
    })

    const kept = await made("paper.create", { kind: "cv", title: "Kept CV" })
    await run("project.toggle_item", {
      projectId: project,
      item: { kind: "paper", id: kept },
      on: true,
    })
    expect((await run("project.delete", { projectId: project })).ok).toBe(true)
    expect((await projectsOf()).map((p) => p.id)).not.toContain(project)
    expect((await run("paper.rename", { paperId: kept, title: "Still here" })).ok).toBe(true)
  })

  it("refuses an empty name", async () => {
    expect((await run("project.create", { name: "   " })).ok).toBe(false)
  })
})
