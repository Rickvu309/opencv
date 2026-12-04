import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { Hono } from "hono"
import type { Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { PaperId } from "../../domain/paper/ids.ts"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import { keptView } from "../../domain/paper/ops.ts"
import { schemaFor } from "../../domain/paper/schema.ts"
import { type Paper, paperAggregate } from "../../domain/paper/paper.ts"
import { MAX_STEP_BATCH_BYTES } from "../../domain/paper/step-limits.ts"
import { dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { papers } from "../db/schema/paper.ts"
import { type Tx, userRead } from "../db/user-tx.ts"
import type { PrintablePaper, RenderJobs } from "../jobs/render.ts"
import type { ApiDeps } from "../registry/http.ts"
import type { Repository } from "../registry/repositories.ts"
import { paperDocx } from "./docx.ts"
import { StepBatch, appendSteps, readSteps } from "./steps.ts"
import { renderPageHtml } from "./thumbnail.ts"

type PaperRecord = typeof papers.$inferSelect

export const paperRepository: Repository<Paper> = {
  kind: paperAggregate,
  async load(tx, ids) {
    if (ids.length === 0) return new Map()
    const rows = await tx.db
      .select()
      .from(papers)
      .where(and(eq(papers.userId, tx.userId), inArray(papers.id, [...ids])))
    return new Map(rows.map((r) => [r.id, toRow(r)]))
  },
  writes(tx, before, next) {
    return [...next.values()].map((row) => {
      const deletedAt = row.deletedAt ? dateFromInstant(row.deletedAt) : null
      if (!before.has(row.id)) {
        return tx.db.insert(papers).values({
          id: row.id,
          userId: tx.userId,
          kind: row.kind,
          title: row.title,
          doc: row.doc,
          version: 1,
          deletedAt,
        })
      }
      // The step log owns `doc`, so an update writes only the row's own columns.
      return tx.db
        .update(papers)
        .set({
          title: row.title,
          deletedAt,
          version: sql`${papers.version} + 1`,
          updatedAt: sql`now()`,
        })
        .where(and(eq(papers.userId, tx.userId), eq(papers.id, row.id)))
    })
  },
}

function toRow(r: PaperRecord): Paper {
  return {
    id: r.id,
    version: r.version,
    deletedAt: r.deletedAt ? instantFromDate(r.deletedAt) : null,
    kind: r.kind,
    title: r.title,
    doc: r.doc,
  }
}

export type PaperCard = {
  readonly id: string
  readonly kind: Paper["kind"]
  readonly title: string
  readonly version: number
  readonly updatedAt: string
  /** Page 1 of the read-only page, which the library scales down. */
  readonly thumbnail: string
}

/** The library, most recently changed first. */
export async function listPapers(tx: Tx): Promise<PaperCard[]> {
  const rows = await tx.db
    .select({
      id: papers.id,
      kind: papers.kind,
      title: papers.title,
      version: papers.version,
      updatedAt: papers.updatedAt,
      doc: papers.doc,
    })
    .from(papers)
    .where(and(eq(papers.userId, tx.userId), isNull(papers.deletedAt)))
    .orderBy(desc(papers.updatedAt), desc(papers.id))
  return rows.map(({ doc, updatedAt, ...row }) => ({
    ...row,
    updatedAt: updatedAt.toISOString(),
    thumbnail: renderPageHtml(row.kind, doc, { pageOne: true }),
  }))
}

export type PaperPage = Omit<PaperCard, "thumbnail"> & {
  readonly docVersion: number
  readonly doc: Paper["doc"]
  readonly page: string
}

export async function readPaper(tx: Tx, id: PaperId): Promise<PaperPage | null> {
  const [row] = await tx.db
    .select()
    .from(papers)
    .where(and(eq(papers.userId, tx.userId), eq(papers.id, id), isNull(papers.deletedAt)))
  if (!row) return null
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    docVersion: row.docVersion,
    doc: row.doc,
    page: renderPageHtml(row.kind, row.doc),
  }
}

/**
 * The stored Paper for export in the kept view, with every pending Coach change undone, or null
 * when it is not this person's or is deleted. `live` is the document with its changes.
 */
export async function readPrintable(
  tx: Tx,
  id: PaperId,
): Promise<(PrintablePaper & { readonly live: PaperDocJson }) | null> {
  const [row] = await tx.db
    .select({
      kind: papers.kind,
      title: papers.title,
      doc: papers.doc,
      docVersion: papers.docVersion,
    })
    .from(papers)
    .where(and(eq(papers.userId, tx.userId), eq(papers.id, id), isNull(papers.deletedAt)))
  if (!row) return null
  const kept = keptView(schemaFor(row.kind).nodeFromJSON(row.doc)).toJSON() as PaperDocJson
  return { ...row, doc: kept, live: row.doc }
}

/** "Junior Marketing CV.pdf", with a plain fallback for clients that ignore `filename*`. */
function attachment(title: string, ext: "pdf" | "docx", inline: boolean): string {
  const safe = title
    .split("")
    .map((ch) => (ch < " " || ch === "\u007f" || ch === "/" || ch === "\\" ? " " : ch))
  const name = `${safe.join("").trim() || "Paper"}.${ext}`
  const ascii = name
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .replaceAll('"', "'")
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

const MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const

export function paperRoutes(deps: ApiDeps, renders?: RenderJobs): Hono {
  const api = new Hono()
  const person = async (c: Context) => deps.identify(c.req.raw)
  const paperId = (c: Context) => PaperId.safeParse(c.req.param("id"))

  api.get("/papers", async (c) => {
    const userId = await person(c)
    if (!userId) return unauthenticated(c)
    return c.json({ papers: await listPapers(userRead(deps.db, userId)) })
  })

  api.get("/paper/:id", async (c) => {
    const userId = await person(c)
    if (!userId) return unauthenticated(c)
    const id = paperId(c)
    const page = id.success ? await readPaper(userRead(deps.db, userId), id.data) : null
    return page ? c.json(page) : notFound(c)
  })

  api.get("/paper/:id/steps", async (c) => {
    const userId = await person(c)
    if (!userId) return unauthenticated(c)
    const id = paperId(c)
    const since = Number(c.req.query("since") ?? "0")
    if (!id.success) return notFound(c)
    if (!Number.isInteger(since) || since < 0) return badVersion(c)
    const res = await readSteps(deps.db, userId, id.data, since)
    if (!res.ok) return res.error === "not_found" ? notFound(c) : badVersion(c)
    return c.json(res.value)
  })

  api.post("/paper/:id/steps", stepsLimit, async (c) => {
    const userId = await person(c)
    if (!userId) return unauthenticated(c)
    const id = paperId(c)
    if (!id.success) return notFound(c)
    const batch = StepBatch.safeParse(await c.req.json().catch(() => null))
    if (!batch.success) {
      const issue = batch.error.issues[0]
      return c.json(
        { code: "schema", path: (issue?.path ?? []).join("."), message: issue?.message ?? "" },
        400,
      )
    }
    const res = await appendSteps(deps.db, userId, id.data, batch.data, new Date())
    if (!res.ok) {
      if (res.error === "seq_reused") return seqReused(c)
      return res.error === "not_found" ? notFound(c) : badVersion(c)
    }
    const status = { accepted: 200, behind: 409, gap: 409, refused: 422 } as const
    return c.json(res.value, status[res.value.status])
  })

  api.get("/paper/:id/fit", async (c) => {
    const userId = await person(c)
    if (!userId) return unauthenticated(c)
    const id = paperId(c)
    if (!id.success) return notFound(c)
    if (!renders) return unavailable(c)
    const tx = userRead(deps.db, userId)
    const verdict = await renders.verdict(id.data, () => readPrintable(tx, id.data))
    return verdict ? c.json(verdict) : notFound(c)
  })

  api.get("/paper/:id/:file{(pdf|docx)}", async (c) => {
    const userId = await person(c)
    if (!userId) return unauthenticated(c)
    const id = paperId(c)
    const ext = c.req.param("file") === "docx" ? "docx" : "pdf"
    const paper = id.success ? await readPrintable(userRead(deps.db, userId), id.data) : null
    if (!paper) return notFound(c)
    if (ext === "pdf" && !renders) return unavailable(c)
    const bytes =
      ext === "pdf" && renders
        ? await renders.pdf(paper)
        : await paperDocx(paper.kind, paper.doc, paper.title)
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": MIME[ext],
      "content-disposition": attachment(paper.title, ext, c.req.query("inline") === "1"),
      "cache-control": "no-store",
      "x-doc-version": String(paper.docVersion),
    })
  })

  return api
}

const stepsLimit = bodyLimit({
  maxSize: MAX_STEP_BATCH_BYTES,
  onError: (c) => c.json({ code: "too_large" }, 413),
})

const unavailable = (c: Context) => c.json({ code: "unavailable" }, 503)
const unauthenticated = (c: Context) => c.json({ code: "unauthenticated" }, 401)
const notFound = (c: Context) => c.json({ code: "not_found" }, 404)
const seqReused = (c: Context) =>
  c.json(
    {
      code: "seq_reused",
      message:
        "These seqs were already used for different steps. Read the steps since your version.",
    },
    409,
  )
const badVersion = (c: Context) =>
  c.json({ code: "schema", path: "version", message: "The version is past the Paper's." }, 400)
