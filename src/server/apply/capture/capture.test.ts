import { readFileSync } from "node:fs"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Actor } from "../../../domain/change/index.ts"
import { type CommandId, UserId } from "../../../domain/ids.ts"
import { systemClock } from "../../../domain/time.ts"
import type { ModelClient, StructuredCall } from "../../coach/anthropic.ts"
import { fakeClient } from "../../coach/fake.ts"
import { type Database, openDatabase } from "../../db/client.ts"
import { jobs } from "../../db/schema/apply.ts"
import { usageLedger } from "../../db/schema/coach.ts"
import { dispatch } from "../../registry/dispatch.ts"
import { readBoard } from "../read.ts"
import { type CaptureDeps, captureJob } from "./capture.ts"
import type { Fetched } from "./fetch.ts"

let database: Database
const userId = UserId.parse("5d6e7f80-91a2-4b3c-8d4e-5f6071829304")
const person: Actor = { kind: "person", userId }
const careerviet = readFileSync(
  new URL("../../../../tests/fixtures/job-posts/pages/careerviet-01.html", import.meta.url),
  "utf8",
)
const CAREERVIET_LINK =
  "https://careerviet.vn/vi/tim-viec-lam/chi-huy-truong-giam-sat-mep-phu-quoc-ha-noi.35C8F2CA.html"

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

function counting(inner: ModelClient = fakeClient()): ModelClient & { calls: StructuredCall[] } {
  const calls: StructuredCall[] = []
  return {
    runtime: "fake",
    coachTurn: (call) => fakeClient().coachTurn(call),
    calls,
    structured(call) {
      calls.push(call)
      return inner.structured(call)
    },
  }
}

function deps(pages: Record<string, Fetched> = {}, model = counting()) {
  const fetched: string[] = []
  const d: CaptureDeps & { fetched: string[]; model: typeof model } = {
    db: database.db,
    model,
    fetched,
    fetchPage: async (link) => {
      fetched.push(link)
      return pages[link] ?? { ok: false, reason: "blocked", status: 403 }
    },
  }
  return d
}

const capture = (d: CaptureDeps, input: { link?: string; text?: string }) =>
  captureJob(d, userId, { captureId: crypto.randomUUID(), ...input })

async function add(input: {
  role: string
  company: string
  deadline: string | null
  url: string | null
}) {
  const body = { commandId: crypto.randomUUID() as CommandId, input: { jobs: [input] } }
  const res = await dispatch(database.db, "job.add", body, person, systemClock())
  if (!res.ok) return res
  const [jobId] = (res.value.response.result as { jobIds: string[] }).jobIds
  return { ...res, jobId: jobId as string }
}

describe("job.capture", () => {
  it("fills a CareerViet link from JSON-LD with no model call", async () => {
    const d = deps({
      [CAREERVIET_LINK]: { ok: true, html: careerviet, finalUrl: CAREERVIET_LINK, truncated: true },
    })
    expect(await capture(d, { link: `${CAREERVIET_LINK}?utm_source=zalo` })).toEqual({
      status: "filled",
      link: CAREERVIET_LINK,
      source: "jsonld",
      fields: {
        role: "Chỉ huy trưởng/Giám Sát Mep (Phú Quốc/Hà Nội)",
        company: "CÔNG TY TNHH CÔNG NGHỆ LONG KHANG",
        deadline: "2026-12-29",
      },
    })
    expect(d.model.calls).toHaveLength(0)
  })

  it("asks for the text on sites that block server fetch, without fetching", async () => {
    const d = deps()
    for (const link of [
      "https://www.topcv.vn/viec-lam/business-analyst/2354367.html",
      "https://www.linkedin.com/jobs/view/4299327123/",
      "https://www.facebook.com/groups/1001557246671612/posts/2325211490972841/",
      "https://itviec.com/it-jobs/security-architect-itviec-recruitment-consulting-0302",
      "https://www.vietnamworks.com/ky-su-ket-cau-1793702314705171541-2127365-jd",
    ]) {
      expect(await capture(d, { link }), link).toMatchObject({
        status: "needs_text",
        reason: "site_blocks_fetch",
      })
    }
    expect(d.fetched).toEqual([])
  })

  it("asks for the text when the fetch fails", async () => {
    const d = deps()
    expect(await capture(d, { link: "http://169.254.169.254/latest/meta-data/" })).toEqual({
      status: "needs_text",
      link: "http://169.254.169.254/latest/meta-data/",
      reason: "fetch_failed",
    })
  })

  it("fills pasted text through the model and records the call in the ledger, once per capture", async () => {
    const d = deps()
    const captureId = crypto.randomUUID()
    const input = {
      captureId,
      link: "https://www.topcv.vn/viec-lam/brand-intern/2350001.html",
      text: "Brand intern\nCông ty: Kite Studio\nHạn nộp: 05/12/2026",
    }
    const first = await captureJob(d, userId, input)
    await captureJob(d, userId, input)
    expect(first).toEqual({
      status: "filled",
      link: input.link,
      source: "model",
      fields: { role: "Brand intern", company: "Kite Studio", deadline: "2026-12-05" },
    })
    expect(d.fetched).toEqual([])
    const rows = await database.db.select().from(usageLedger).where(eq(usageLedger.userId, userId))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ purpose: "capture", model: "fake", costMicros: 0 })
  })

  it("answers W5.10 for a link already on the board, before any fetch", async () => {
    const added = await add({
      role: "Marketing intern",
      company: "Lumière",
      deadline: null,
      url: "https://lumiere.vn/careers/marketing-intern",
    })
    expect(added.ok).toBe(true)
    const d = deps()
    const res = await capture(d, { link: "lumiere.vn/careers/marketing-intern/?utm_source=fb#top" })
    expect(res).toMatchObject({
      status: "duplicate",
      job: { role: "Marketing intern", company: "Lumière", stage: "maybe" },
    })
    expect(d.fetched).toEqual([])
    expect(d.model.calls).toHaveLength(0)
  })
})

describe("job.add", () => {
  it("puts a numbered job in Maybe? with NFC text and its seeded steps", async () => {
    const decomposed = "Thực tập sinh Marketing".normalize("NFD")
    const res = await add({
      role: ` ${decomposed} `,
      company: "Lumière",
      deadline: "2026-12-05",
      url: null,
    })
    if (!res.ok) throw new Error(res.error.code)
    const { jobId } = res
    const [row] = await database.db.select().from(jobs).where(eq(jobs.id, jobId))
    expect(row).toMatchObject({
      role: "Thực tập sinh Marketing",
      stage: "maybe",
      deadline: "2026-12-05",
    })
    expect(row?.role).toBe(row?.role.normalize("NFC"))
    const board = await readBoard(database.db, userId)
    const numbers = board.cards.map((c) => c.number)
    expect(board.cards.find((c) => c.id === jobId)?.number).toBe(Math.max(...numbers))
    expect(new Set(numbers).size).toBe(numbers.length)
  })

  it("refuses a missing role with W5.11's sentence", async () => {
    const res = await add({ role: "  ", company: "Kite Studio", deadline: null, url: null })
    expect(res).toEqual({
      ok: false,
      error: {
        code: "schema",
        path: "input.jobs.0.role",
        message: "Add the role to save this job.",
      },
    })
  })

  it("refuses a second job with the same link and names the first", async () => {
    const url = "https://careerviet.vn/vi/tim-viec-lam/ke-toan-tong-hop.35C8EE7E.html"
    const first = await add({ role: "Kế Toán Tổng Hợp", company: "Phúc Lâm", deadline: null, url })
    if (!first.ok) throw new Error(first.error.code)
    const { jobId } = first
    const again = await add({
      role: "Kế Toán",
      company: "Phúc Lâm",
      deadline: null,
      url: "https://careerviet.vn/en/search-job/general-accountant.35C8EE7E.html",
    })
    expect(again).toEqual({ ok: false, error: { code: "duplicate", existing: { id: jobId } } })
  })

  it("replays the same command id without a second job", async () => {
    const body = {
      commandId: crypto.randomUUID() as CommandId,
      input: {
        jobs: [{ role: "Growth analyst intern", company: "Nami Labs", deadline: null, url: null }],
      },
    }
    const a = await dispatch(database.db, "job.add", body, person, systemClock())
    const b = await dispatch(database.db, "job.add", body, person, systemClock())
    expect(a.ok && b.ok && b.value.replayed).toBe(true)
    const rows = await database.db.select().from(jobs).where(eq(jobs.role, "Growth analyst intern"))
    expect(rows).toHaveLength(1)
  })

  it("undoes an add by retiring the job", async () => {
    const res = await add({
      role: "Content marketing intern",
      company: "Kite Studio",
      deadline: null,
      url: null,
    })
    if (!res.ok) throw new Error(res.error.code)
    const undo = await dispatch(
      database.db,
      "receipt.undo",
      {
        commandId: crypto.randomUUID() as CommandId,
        input: { receiptId: res.value.response.receiptId },
      },
      person,
      systemClock(),
    )
    expect(undo.ok).toBe(true)
    const { jobId } = res
    expect((await readBoard(database.db, userId)).cards.some((c) => c.id === jobId)).toBe(false)
  })
})
