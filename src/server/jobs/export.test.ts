import { inflateRawSync } from "node:zlib"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { DEFAULT_STAGE } from "../../domain/apply/stages.ts"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { insertJobs } from "../apply/jobs.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { withUserTx } from "../db/user-tx.ts"
import { dispatch } from "../registry/dispatch.ts"
import { buildExport } from "./export.ts"
import type { PrintablePaper } from "./render.ts"

let database: Database
const linh = UserId.parse("8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f")

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
  for (const [kind, title] of [
    ["cv", "Junior Marketing CV"],
    ["cv", "Junior Marketing CV"],
    ["letter", "Cover letter: Lumière"],
  ] as const) {
    await run("paper.create", { kind, title })
  }
  await run("paper.create", { kind: "cv", title: "Old draft" }).then(async (paperId) =>
    run("paper.delete", { paperId }),
  )
  const now = systemClock().now
  await withUserTx(database.db, linh, crypto.randomUUID() as CommandId, (tx) =>
    insertJobs(tx, [
      {
        number: 1,
        stage: DEFAULT_STAGE,
        role: "Marketing intern",
        company: "Lumière, Inc.",
        createdAt: now,
        stageEnteredAt: now,
        lastActivityAt: now,
      },
      {
        number: 2,
        stage: DEFAULT_STAGE,
        role: "Nhân viên kinh doanh",
        company: "Lotus Bank",
        createdAt: now,
        stageEnteredAt: now,
        lastActivityAt: now,
      },
    ]),
  )
})
afterAll(() => database.close())

async function run(name: string, input: unknown): Promise<string> {
  const res = await dispatch(
    database.db,
    name,
    { commandId: crypto.randomUUID(), input },
    { kind: "person", userId: linh },
    systemClock(),
  )
  if (!res.ok) throw new Error(`${name}: ${res.error.code}`)
  return (res.value.response.result as { paperId?: string } | null)?.paperId ?? ""
}

/** Reads a zip back through its central directory, the way unzip tools do. */
function unzip(bytes: Uint8Array): Map<string, Buffer> {
  const buf = Buffer.from(bytes)
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  const count = buf.readUInt16LE(end + 10)
  let at = buf.readUInt32LE(end + 16)
  const out = new Map<string, Buffer>()
  for (let i = 0; i < count; i++) {
    const size = buf.readUInt32LE(at + 20)
    const nameLength = buf.readUInt16LE(at + 28)
    const offset = buf.readUInt32LE(at + 42)
    const name = buf.subarray(at + 46, at + 46 + nameLength).toString("utf8")
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28)
    out.set(name, inflateRawSync(buf.subarray(start, start + size)))
    at += 46 + nameLength
  }
  return out
}

describe("buildExport", () => {
  it("holds every live Paper as PDF and JSON and the board as CSV", async () => {
    const printed: string[] = []
    const pdf = async (paper: PrintablePaper) => {
      printed.push(paper.title)
      return new TextEncoder().encode(`%PDF-1.7 ${paper.title}`)
    }
    const files = unzip(await buildExport({ db: database.db, pdf }, linh))

    expect([...files.keys()].sort()).toEqual([
      "apply/jobs.csv",
      "papers/Cover letter Lumière.json",
      "papers/Cover letter Lumière.pdf",
      "papers/Junior Marketing CV (2).json",
      "papers/Junior Marketing CV (2).pdf",
      "papers/Junior Marketing CV.json",
      "papers/Junior Marketing CV.pdf",
    ])
    expect(printed.sort()).toEqual([
      "Cover letter: Lumière",
      "Junior Marketing CV",
      "Junior Marketing CV",
    ])
    expect(files.get("papers/Junior Marketing CV.pdf")?.toString()).toMatch(/^%PDF-1\.7/)
    const json = JSON.parse(files.get("papers/Cover letter Lumière.json")?.toString() ?? "")
    expect(json).toMatchObject({ title: "Cover letter: Lumière", kind: "letter" })
    expect(json.doc.type).toBe("doc")

    const csv = files.get("apply/jobs.csv")?.toString("utf8") ?? ""
    const lines = csv.replace(/^﻿/, "").trimEnd().split("\r\n")
    expect(lines[0]).toBe(
      "Number,Role,Company,Stage,Deadline,Link,Applied on,Follow up on,Reply by,Closed on,Note",
    )
    expect(lines.slice(1)).toEqual([
      `1,Marketing intern,"Lumière, Inc.",${DEFAULT_STAGE},,,,,,,`,
      `2,Nhân viên kinh doanh,Lotus Bank,${DEFAULT_STAGE},,,,,,,`,
    ])
  })
})
