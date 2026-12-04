import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { connectionConfig, emailKey } from "./common.mjs"
import { headDocV1 } from "./convert-papers.mjs"
import { countV1 } from "./count.mjs"
import { groupPeople, importV1, projectFreeze } from "./import-v1.mjs"
import { corpus, isLocal, v1DocFromCorpus } from "./seed-v1.mjs"

const MIGRATIONS = fileURLToPath(new URL("../../src/server/db/migrations", import.meta.url))
const AT = "2026-11-01T00:00:00.000Z"

/** pg's Pool and Client surface over one PGlite, so the scripts run unchanged. */
function pglitePool(db) {
  const query = async (text, params) => {
    const r = await db.query(text, params)
    return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }
  }
  return { query, connect: async () => ({ query, release() {} }), end: async () => {} }
}

const user = (id, email, name = "") => ({
  id,
  name,
  email,
  email_verified: true,
  image: null,
  time_zone: "Asia/Ho_Chi_Minh",
  start_page: "apply",
  notify_email: true,
  notify_browser: false,
  created_at: AT,
  updated_at: AT,
})

// The verifier's duplicates: case, a tab around the address, and NFC against NFD.
const USERS = [
  user("v1-case-a", "Case@Example.test", "Lan"),
  user("v1-case-b", "case@example.test\t"),
  user("v1-case-c", "CASE@EXAMPLE.TEST"),
  user("v1-jose-nfc", "josé@example.test", "José"),
  user("v1-jose-nfd", "josé@example.test"),
]

describe("email normalizing", () => {
  it("folds case, surrounding whitespace and Unicode form like the app's log-in", () => {
    expect(emailKey(" Case@Example.TEST\t")).toBe("case@example.test")
    expect(emailKey("josé@example.test")).toBe(emailKey("JOSÉ@example.test"))
  })

  it("gives count.mjs and the import the same people", async () => {
    const db = new PGlite()
    await db.exec(`
      create schema opencv_app;
      create table opencv_app."user" (id text primary key, email text not null);
      create table opencv_app.paper_docs (id text primary key, user_id text, snapshot_version int);
      create table opencv_app.paper_changes (doc_id text, from_version int);
      create table opencv_app.jobs (id text primary key, user_id text, stage text);
      create table opencv_app.job_checklist (id text primary key);`)
    for (const u of USERS)
      await db.query(`insert into opencv_app."user" (id, email) values ($1, $2)`, [u.id, u.email])
    const counts = await countV1(undefined, { client: pglitePool(db) })
    await db.close()
    expect(groupPeople(USERS).size).toBe(2)
    expect(counts.people).toBe(2)
    expect(counts.users).toBe(5)
  })
})

describe("TLS on the scripts' connections", () => {
  it("refuses a remote host without sslmode, before connecting", async () => {
    const url = "postgres://u:secret@db.example.com:5432/railway"
    expect(() => connectionConfig(url, "t")).toThrow(
      /refusing to connect to db\.example\.com without TLS/,
    )
    expect(() => connectionConfig(url, "t")).not.toThrow(/secret/)
    await expect(countV1(url)).rejects.toThrow(/without TLS/)
    for (const mode of ["disable", "allow", "prefer", "no-verify"])
      expect(() => connectionConfig(`${url}?sslmode=${mode}`, "t")).toThrow(/without TLS/)
  })

  it("judges the host pg really uses, ?host= included", () => {
    const url = "postgres://u:p@127.0.0.1:5432/x?host=db.example.com"
    expect(() => connectionConfig(url, "t")).toThrow(/db\.example\.com/)
    expect(isLocal(url)).toBe(false)
  })

  it("lets this machine and Docker service names connect as they are", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]", "postgres", "db_1"]) {
      const url = `postgres://u:p@${host}:5432/x`
      expect(connectionConfig(url, "t")).toEqual({ connectionString: url, application_name: "t" })
    }
  })

  it("maps sslmode as libpq does and takes TLS options off the URL", () => {
    const base = "postgres://u:p@shuttle.proxy.rlwy.net:41234/railway"
    const require = connectionConfig(`${base}?sslmode=require`, "t")
    expect(require.ssl).toEqual({ rejectUnauthorized: false })
    expect(require.connectionString).toBe(base)
    expect(connectionConfig(`${base}?sslmode=verify-full`, "t").ssl).toEqual({
      rejectUnauthorized: true,
      ca: undefined,
    })
  })
})

describe("the write freeze projection", () => {
  it("counts both imports of step 5", () => {
    const one = projectFreeze({ exportMs: 0, importMs: 60_000 })
    const none = projectFreeze({ exportMs: 0, importMs: 0 })
    expect(one.importRuns).toBe(2)
    expect(one.minutes - none.minutes).toBe(2)
    expect(projectFreeze({ exportMs: 60_000, importMs: 4.5 * 60_000 }).overLimit).toBe(false)
    expect(projectFreeze({ exportMs: 60_000, importMs: 5 * 60_000 }).overLimit).toBe(true)
  })
})

const GOOD = "11111111-1111-4111-8111-111111111111"
const BAD = "22222222-2222-4222-8222-222222222222"
const JOB = "33333333-3333-4333-8333-333333333333"

/** An old Paper whose `bullet_list` node the converter's schema does not know. */
function unknownNodePaper(good) {
  return {
    ...good,
    content: [
      good.content[0],
      {
        type: "bullet_list",
        content: [{ type: "list_item", content: [{ type: "text", text: "Kept every list item" }] }],
      },
    ],
  }
}

/** The converter fix the test stands in for: list items become old text blocks. */
const liftLists = (node) =>
  node.type === "bullet_list"
    ? node.content.map((item) => ({
        type: "text_block",
        attrs: { list: "bullet" },
        content: item.content,
      }))
    : { ...node, ...(node.content && { content: node.content.flatMap(liftLists) }) }
const fixedHeadDoc = (snapshot, changes) => headDocV1(liftLists(snapshot), changes)

function writeExport(dir, files) {
  const manifest = { exportedAt: AT, frozen: true, ms: 1_000, counts: {}, sha256: {} }
  for (const [name, rows] of Object.entries(files)) {
    const body = rows.map((r) => `${JSON.stringify(r)}\n`).join("")
    writeFileSync(join(dir, `${name}.ndjson`), body)
    manifest.counts[name] = rows.length
    manifest.sha256[name] = createHash("sha256").update(body).digest("hex")
  }
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest))
}

describe("a Paper with an unknown node", () => {
  let db
  let pool
  let dir
  const paper = (id, snapshot) => ({
    id,
    user_id: "v1-case-a",
    name: "Lan CV",
    kind: "cv",
    is_favorite: true,
    snapshot,
    snapshot_version: 3,
    head_version: 3,
    created_at: AT,
    updated_at: AT,
    changes: [],
  })

  beforeAll(async () => {
    db = new PGlite()
    await migrate(drizzle(db), { migrationsFolder: MIGRATIONS })
    pool = pglitePool(db)
    dir = mkdtempSync(join(tmpdir(), "oc19-import-"))
    const good = v1DocFromCorpus(corpus()[0])
    writeExport(dir, {
      users: USERS,
      jobs: [
        {
          id: JOB,
          user_id: "v1-case-b",
          title: "Designer",
          company: "Acme",
          stage: "saved",
          position: 0,
          location: null,
          job_url: null,
          interview_at: null,
          deadline: null,
          recruiter_name: null,
          recruiter_email: null,
          cv_doc_id: BAD,
          starred: true,
          created_at: AT,
          updated_at: AT,
        },
      ],
      checklist: [],
      papers: [paper(GOOD, good), paper(BAD, unknownNodePaper(good))],
    })
  })

  afterAll(async () => {
    await db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const one = async (sql) => (await db.query(sql)).rows[0]
  const failedList = () => JSON.parse(readFileSync(join(dir, "replay-failed.json"), "utf8"))

  it("is listed in the export folder and skipped, and everything else imports", async () => {
    const first = await importV1(dir, undefined, { pool, concurrency: 1 })
    expect(first.people).toBe(2)
    expect(first.replayFailed.map((f) => f.paperId)).toEqual([BAD])
    expect(first.replayFailedList).toBe(join(dir, "replay-failed.json"))
    expect(failedList()).toEqual([
      expect.objectContaining({ paperId: BAD, oldUserId: "v1-case-a" }),
    ])
    expect(statSync(join(dir, "replay-failed.json")).mode & 0o777).toBe(0o600)
    expect(await one("select count(*)::int as n from papers")).toEqual({ n: 1 })
    expect(await one(`select cv_paper_id from jobs where id = '${JOB}'`)).toEqual({
      cv_paper_id: null,
    })
  })

  it("stays listed when rerun before the converter is fixed", async () => {
    const again = await importV1(dir, undefined, {
      pool,
      concurrency: 1,
      only: new Set(failedList().map((f) => f.paperId)),
    })
    expect(again.changedRows).toBe(0)
    expect(failedList().map((f) => f.paperId)).toEqual([BAD])
  })

  it("comes in after the fix with --only, linked to its job, duplicating nothing", async () => {
    const before = await one(`select
      (select count(*) from "user")::int as users, (select count(*) from jobs)::int as jobs,
      (select count(*) from favorites)::int as favorites,
      (select board_version from user_clock limit 1) as board`)
    const fixed = await importV1(dir, undefined, {
      pool,
      concurrency: 1,
      only: new Set(failedList().map((f) => f.paperId)),
      headDoc: fixedHeadDoc,
    })
    expect(fixed.replayFailed).toEqual([])
    expect(failedList()).toEqual([])
    expect(fixed.inserted.papers).toBe(1)
    expect(fixed.inserted.favorites).toBe(1)
    expect(fixed.relinked).toBe(1)
    expect(fixed.inserted.users + fixed.inserted.jobs + fixed.inserted.job_steps).toBe(0)

    const after = await one(`select
      (select count(*) from "user")::int as users, (select count(*) from jobs)::int as jobs,
      (select count(*) from favorites)::int as favorites,
      (select count(*) from papers)::int as papers,
      (select count(distinct id) from papers)::int as distinct_papers`)
    expect(after).toEqual({
      users: before.users,
      jobs: before.jobs,
      favorites: before.favorites + 1,
      papers: 2,
      distinct_papers: 2,
    })
    expect(await one(`select cv_paper_id from jobs where id = '${JOB}'`)).toEqual({
      cv_paper_id: BAD,
    })
    const text = await one(`select doc::text as doc from papers where id = '${BAD}'`)
    expect(text.doc).toContain("Kept every list item")
  })

  it("then a full rerun changes no row", async () => {
    const rerun = await importV1(dir, undefined, { pool, concurrency: 1, headDoc: fixedHeadDoc })
    expect(rerun.changedRows).toBe(0)
    expect(rerun.replayFailed).toEqual([])
  })
})
