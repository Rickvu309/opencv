import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { PaperId } from "../../domain/paper/ids.ts"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import { systemClock } from "../../domain/time.ts"
import { listFavorites } from "../account/favorites.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { papers } from "../db/schema/paper.ts"
import { userRead } from "../db/user-tx.ts"
import { dispatch } from "../registry/dispatch.ts"
import { listPapers, readPaper } from "./papers.ts"
import { renderPageHtml } from "./thumbnail.ts"

let database: Database
const linh = UserId.parse("9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f")
const other = UserId.parse("0d1e2f3a-4b5c-4d6e-9f7a-8b9c0d1e2f3a")

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

async function run(name: string, input: object, userId = linh) {
  const res = await dispatch(
    database.db,
    name,
    { commandId: crypto.randomUUID() as CommandId, input },
    { kind: "person", userId },
    systemClock(),
  )
  if (!res.ok) return res
  return { ok: true as const, result: res.value.response.result as { paperId: string } }
}

async function create(kind: "cv" | "letter" = "cv"): Promise<PaperId> {
  const res = await run("paper.create", { kind })
  if (!res.ok) throw new Error(res.error.code)
  return PaperId.parse(res.result.paperId)
}

const library = (userId = linh) => listPapers(userRead(database.db, userId))

function blockIds(doc: PaperDocJson): string[] {
  const own = typeof doc.attrs?.id === "string" ? [doc.attrs.id] : []
  return [...own, ...(doc.content ?? []).flatMap(blockIds)]
}

describe("paper commands", () => {
  it("creates an Untitled paper that shows in the library with its thumbnail", async () => {
    const id = await create()
    const [card] = (await library()).filter((p) => p.id === id)
    expect(card).toMatchObject({ id, kind: "cv", title: "Untitled paper" })
    expect(card?.thumbnail).toContain('data-template="classic"')
    expect(await library(other)).toEqual([])
  })

  it("starts a new CV in the template the Writing settings name", async () => {
    const res = await run("paper.create", { kind: "cv", template: "modern" })
    if (!res.ok) throw new Error(res.error.code)
    const id = PaperId.parse(res.result.paperId)
    const [card] = (await library()).filter((p) => p.id === id)
    expect(card?.thumbnail).toContain('data-template="modern"')
  })

  it("renames in NFC and refuses an empty title", async () => {
    const id = await create()
    const nfd = "CV Thực tập Marketing".normalize("NFD")
    expect((await run("paper.rename", { paperId: id, title: nfd })).ok).toBe(true)
    const page = await readPaper(userRead(database.db, linh), id)
    expect(page?.title).toBe("CV Thực tập Marketing".normalize("NFC"))
    expect((await run("paper.rename", { paperId: id, title: "   " })).ok).toBe(false)
    expect((await run("paper.rename", { paperId: id, title: "x" }, other)).ok).toBe(false)
  })

  it("duplicates with the same text under new block ids", async () => {
    const id = await create()
    const res = await run("paper.duplicate", { paperId: id })
    if (!res.ok) throw new Error(res.error.code)
    const copyId = PaperId.parse(res.result.paperId)
    const [source, copy] = await Promise.all(
      [id, copyId].map((p) => readPaper(userRead(database.db, linh), p)),
    )
    expect(copy?.title).toBe("Copy of Untitled paper")
    const sourceIds = blockIds(source!.doc)
    const copyIds = blockIds(copy!.doc)
    expect(copyIds).toHaveLength(sourceIds.length)
    expect(copyIds.filter((b) => sourceIds.includes(b))).toEqual([])
    expect(copy?.page.replaceAll(/data-[a-z]+="[^"]*"/g, "")).toBe(
      source?.page.replaceAll(/data-[a-z]+="[^"]*"/g, ""),
    )
  })

  it("deletes softly: the card leaves the library and the row stays", async () => {
    const id = await create("letter")
    expect((await run("paper.delete", { paperId: id })).ok).toBe(true)
    expect((await library()).map((p) => p.id)).not.toContain(id)
    const [row] = await database.db.select().from(papers).where(eq(papers.id, id))
    expect(row?.deletedAt).toBeInstanceOf(Date)
    expect((await run("paper.rename", { paperId: id, title: "Back" })).ok).toBe(false)
  })
})

describe("paper favorites", () => {
  it("read the paper's current title and drop out when it is deleted", async () => {
    const id = await create()
    await run("favorite.toggle", { kind: "paper", targetId: id, on: true })
    await run("paper.rename", { paperId: id, title: "Junior Marketing CV" })
    const titles = async () =>
      (await listFavorites(userRead(database.db, linh)))
        .filter((f) => f.targetId === id)
        .map((f) => f.title)
    expect(await titles()).toEqual(["Junior Marketing CV"])
    await run("paper.delete", { paperId: id })
    expect(await titles()).toEqual([])
  })

  it("refuse a stored title for a paper", async () => {
    const res = await run("favorite.toggle", {
      kind: "paper",
      targetId: crypto.randomUUID(),
      title: "Stale",
      on: true,
    })
    expect(res.ok).toBe(false)
  })
})

describe("the page HTML", () => {
  it("escapes text and leaves out pending Coach insertions", () => {
    const doc: PaperDocJson = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p", style: "normal", align: '"><script>' },
          content: [
            { type: "text", text: "<b>Nguyễn</b> " },
            { type: "text", text: "three", marks: [{ type: "deletion" }] },
            { type: "text", text: "3", marks: [{ type: "insertion" }] },
          ],
        },
      ],
    }
    const html = renderPageHtml("letter", doc)
    expect(html).toContain("&lt;b&gt;Nguyễn&lt;/b&gt; three")
    expect(html).not.toContain("<script>")
    expect(html).not.toContain(">3<")
  })
})
