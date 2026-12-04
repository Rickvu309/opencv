import { crc32, deflateRawSync } from "node:zlib"
import { and, asc, eq, isNull } from "drizzle-orm"
import { type ExportJob, boardCsv, paperFileNames } from "../../domain/commands/account-export.ts"
import type { UserId } from "../../domain/ids.ts"
import type { PaperId } from "../../domain/paper/ids.ts"
import type { Db } from "../db/client.ts"
import { jobs } from "../db/schema/apply.ts"
import { papers } from "../db/schema/paper.ts"
import { userRead } from "../db/user-tx.ts"
import { readPrintable } from "../paper/papers.ts"
import type { PrintablePaper } from "./render.ts"

export type ExportDeps = {
  readonly db: Db
  readonly pdf: (paper: PrintablePaper) => Promise<Uint8Array>
}

export type ZipEntry = { readonly name: string; readonly bytes: Uint8Array }

/** The render pool holds two pages, so two Papers print at once. */
const PRINTS_AT_ONCE = 2

/**
 * "Export your data" (W6.4): every live Paper as PDF and JSON, and the board as CSV, in one
 * zip. It reads only, so a repeated export is just another download.
 */
export async function buildExport(deps: ExportDeps, userId: UserId): Promise<Uint8Array> {
  const tx = userRead(deps.db, userId)
  const rows = await deps.db
    .select({ id: papers.id, title: papers.title })
    .from(papers)
    .where(and(eq(papers.userId, userId), isNull(papers.deletedAt)))
    .orderBy(asc(papers.createdAt))
  const names = paperFileNames(rows.map((r) => r.title))

  const files: ZipEntry[][] = new Array(rows.length)
  let next = 0
  const printer = async () => {
    while (next < rows.length) {
      const i = next++
      const row = rows[i]
      const paper = row ? await readPrintable(tx, row.id as PaperId) : null
      if (!paper) continue
      const { live: _, ...kept } = paper
      files[i] = [
        { name: `papers/${names[i]}.pdf`, bytes: await deps.pdf(kept) },
        {
          name: `papers/${names[i]}.json`,
          bytes: utf8(
            JSON.stringify({ title: kept.title, kind: kept.kind, doc: kept.doc }, null, 2),
          ),
        },
      ]
    }
  }
  await Promise.all(Array.from({ length: PRINTS_AT_ONCE }, printer))

  const board: ExportJob[] = (
    await deps.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.userId, userId), isNull(jobs.deletedAt)))
      .orderBy(asc(jobs.number))
  ).map((j) => ({
    number: j.number,
    role: j.role,
    company: j.company,
    stage: j.stage,
    deadline: j.deadline,
    link: j.url,
    appliedOn: j.appliedOn,
    followUpOn: j.followUpOn,
    replyBy: j.replyBy,
    closedOn: j.closedOn,
    note: j.note,
  }))

  return zip([...files.flat(), { name: "apply/jobs.csv", bytes: utf8(boardCsv(board)) }])
}

const utf8 = (text: string) => new TextEncoder().encode(text)

/** A deflated zip with UTF-8 names, which every unzip tool reads. */
export function zip(entries: readonly ZipEntry[], at = new Date()): Uint8Array {
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1)
  const date = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8")
    const data = deflateRawSync(entry.bytes)
    const crc = crc32(entry.bytes)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(entry.bytes.length, 22)
    local.writeUInt16LE(name.length, 26)
    parts.push(local, name, data)

    const header = Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(20, 6)
    header.writeUInt16LE(0x0800, 8)
    header.writeUInt16LE(8, 10)
    header.writeUInt16LE(time, 12)
    header.writeUInt16LE(date, 14)
    header.writeUInt32LE(crc, 16)
    header.writeUInt32LE(data.length, 20)
    header.writeUInt32LE(entry.bytes.length, 24)
    header.writeUInt16LE(name.length, 28)
    header.writeUInt32LE(offset, 42)
    central.push(header, name)
    offset += local.length + name.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return new Uint8Array(Buffer.concat([...parts, directory, end]))
}
