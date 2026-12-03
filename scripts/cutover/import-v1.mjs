// Imports an export-v1.mjs dump into the new app's database: one account per email, its Papers
// converted by convert-papers.mjs, and its jobs with `saved` moved to Maybe?.
//
//   node scripts/cutover/import-v1.mjs --in <export-dir> --db "$DATABASE_URL" [--concurrency 4]
//
// Boot the new app on the database first, so its migrations have run. Each person imports in
// one transaction and every insert skips rows that exist, so a second run changes no row.
// Exits 1 when any Paper's step log does not replay; those Papers are listed and skipped.
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { FOLLOW_UP_DAYS, STAGE_IDS } from "../../src/domain/apply/stages.ts"
import { uuidV5 } from "../../src/domain/ids.ts"
import { START_PAGES } from "../../src/domain/routes.ts"
import { canonicalKeyOf } from "../../src/server/apply/capture/canonical.ts"
import { arg } from "./count.mjs"
import {
  convertPaper,
  headDocV1,
  kindOf,
  paperText,
  readNdjson,
  v1Text,
} from "./convert-papers.mjs"
import { readManifest } from "./export-v1.mjs"

const DEFAULT_ZONE = "Asia/Ho_Chi_Minh"

/** archive/v1 stage to the new stage. Old names from before archive/v1's rename map too. */
export const STAGE_MAP = {
  saved: "maybe",
  applied: "applied",
  interview: "interview",
  offer: "offer",
  closed: "closed",
  inbox: "maybe",
  prep: "maybe",
  sent: "applied",
  live: "interview",
}

const emailKey = (email) => email.trim().toLowerCase()

function zoneOr(zone) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone })
    return zone
  } catch {
    return DEFAULT_ZONE
  }
}

const localDate = (instant, zone) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant))

function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** One person per email. Accounts whose emails differ only in case merge into one. */
export function groupPeople(users) {
  const people = new Map()
  for (const u of users) {
    const key = emailKey(u.email)
    const person = people.get(key) ?? { email: key, accounts: [] }
    person.accounts.push(u)
    people.set(key, person)
  }
  for (const person of people.values()) {
    const named = person.accounts.filter((a) => a.name.trim())
    person.main = [...(named.length > 0 ? named : person.accounts)].sort((a, b) =>
      String(b.updated_at).localeCompare(String(a.updated_at)),
    )[0]
  }
  return people
}

function jobRow(job, userId, zone, papers, keys, importedAt) {
  const stage = STAGE_MAP[job.stage] ?? "maybe"
  const lastDay = localDate(job.updated_at, zone)
  const key = canonicalKeyOf(job.job_url)
  const canonicalKey = key && !keys.has(key) ? key : null
  if (canonicalKey) keys.add(canonicalKey)
  const recruiter = [job.recruiter_name, job.recruiter_email && `<${job.recruiter_email}>`]
    .filter(Boolean)
    .join(" ")
  const note = [job.location && `Location: ${job.location}`, recruiter && `Recruiter: ${recruiter}`]
    .filter(Boolean)
    .join("\n")
  return {
    id: job.id,
    user_id: userId,
    stage,
    role: job.title.normalize("NFC").trim(),
    company: job.company.normalize("NFC").trim(),
    deadline: job.deadline,
    url: job.job_url,
    canonical_key: canonicalKey,
    cv_paper_id: job.cv_doc_id && papers.has(job.cv_doc_id) ? job.cv_doc_id : null,
    applied_on: stage === "applied" ? lastDay : null,
    follow_up_on: stage === "applied" ? addDays(lastDay, FOLLOW_UP_DAYS) : null,
    closed_on: stage === "closed" ? lastDay : null,
    note: note.normalize("NFC"),
    stage_entered_at: job.updated_at,
    // The import is the last activity, so the quiet sweep does not move every old job to
    // Not now on the person's first visit.
    last_activity_at: importedAt,
    created_at: job.created_at,
    updated_at: job.updated_at,
  }
}

async function insertRows(client, table, columns, rows) {
  if (rows.length === 0) return 0
  const defs = columns.map(([name, type]) => `${name} ${type}`).join(", ")
  const names = columns.map(([name]) => name).join(", ")
  const { rowCount } = await client.query(
    `insert into ${table} (${names}) select ${names} from jsonb_to_recordset($1::jsonb) as r(${defs}) on conflict do nothing`,
    [JSON.stringify(rows)],
  )
  return rowCount
}

/** Adds after the await, so concurrent people never overwrite each other's counts. */
function add(totals, table, n) {
  totals.inserted[table] += n
}

async function importPerson(client, person, data, importedAt, totals) {
  const u = person.main
  const oldIds = new Set(person.accounts.map((a) => a.id))
  await client.query("begin")
  try {
    const zone = zoneOr(u.time_zone)
    const created = await client.query(
      `insert into "user" (id, name, email, email_verified, image, time_zone, start_page, plan,
         notify_email, notify_browser, created_at, updated_at)
       values ($1, $2, $3, true, $4, $5, $6, 'free', $7, $8, $9, $10)
       on conflict (email) do nothing returning id`,
      [
        uuidV5(`v1-user:${person.email}`),
        u.name.normalize("NFC").trim(),
        person.email,
        u.image,
        zone,
        START_PAGES.includes(u.start_page) ? u.start_page : "apply",
        u.notify_email,
        u.notify_browser,
        u.created_at,
        u.updated_at,
      ],
    )
    const userId =
      created.rows[0]?.id ??
      (await client.query(`select id from "user" where email = $1`, [person.email])).rows[0].id
    totals.inserted.users += created.rowCount
    const clock = await client.query(
      "insert into user_clock (user_id) values ($1) on conflict do nothing",
      [userId],
    )
    totals.inserted.user_clock += clock.rowCount
    await client.query("select 1 from user_clock where user_id = $1 for update", [userId])

    const papers = []
    for (const id of person.accounts.flatMap((a) => data.papersByUser.get(a.id) ?? [])) {
      const paper = data.papers.get(id)
      let head
      try {
        head = headDocV1(paper.snapshot, paper.changes)
      } catch (e) {
        totals.replayFailed.push({ paperId: paper.id, error: e.message })
        continue
      }
      const kind = kindOf(paper.kind)
      const { doc, dropped, fellBack } = convertPaper(kind, head, paper.id)
      if (paperText(doc) !== v1Text(head))
        throw new Error(`Paper ${paper.id} lost text in conversion`)
      if (fellBack) totals.fellBack++
      for (const [k, v] of Object.entries(dropped)) totals.dropped[k] = (totals.dropped[k] ?? 0) + v
      papers.push({
        id: paper.id,
        user_id: userId,
        kind,
        title:
          paper.name.normalize("NFC").trim().slice(0, 200) || (kind === "cv" ? "CV" : "Letter"),
        doc,
        version: 1,
        created_at: paper.created_at,
        updated_at: paper.updated_at,
      })
    }
    add(
      totals,
      "papers",
      await insertRows(
        client,
        "papers",
        [
          ["id", "uuid"],
          ["user_id", "uuid"],
          ["kind", "text"],
          ["title", "text"],
          ["doc", "jsonb"],
          ["version", "int"],
          ["created_at", "timestamptz"],
          ["updated_at", "timestamptz"],
        ],
        papers,
      ),
    )
    const paperIds = new Set(papers.map((p) => p.id))

    const oldJobs = person.accounts
      .flatMap((a) => data.jobsByUser.get(a.id) ?? [])
      .sort(
        (a, b) =>
          String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id),
      )
    const present = new Set(
      (
        await client.query("select id from jobs where id = any($1::uuid[])", [
          oldJobs.map((j) => j.id),
        ])
      ).rows.map((r) => r.id),
    )
    const keys = new Set(
      (
        await client.query(
          "select canonical_key from jobs where user_id = $1 and deleted_at is null and canonical_key is not null",
          [userId],
        )
      ).rows.map((r) => r.canonical_key),
    )
    const {
      rows: [{ top }],
    } = await client.query(
      "select coalesce(max(number), 0)::int as top from jobs where user_id = $1",
      [userId],
    )
    const fresh = oldJobs.filter((j) => !present.has(j.id))
    for (const j of fresh) totals.unknownStage += STAGE_MAP[j.stage] ? 0 : 1
    const jobs = fresh.map((j, i) => ({
      ...jobRow(j, userId, zoneOr(u.time_zone), paperIds, keys, importedAt),
      number: top + i + 1,
      version: 1,
    }))
    add(
      totals,
      "jobs",
      await insertRows(
        client,
        "jobs",
        [
          ["id", "uuid"],
          ["user_id", "uuid"],
          ["number", "int"],
          ["stage", "job_stage"],
          ["role", "text"],
          ["company", "text"],
          ["deadline", "date"],
          ["url", "text"],
          ["canonical_key", "text"],
          ["cv_paper_id", "uuid"],
          ["applied_on", "date"],
          ["follow_up_on", "date"],
          ["closed_on", "date"],
          ["note", "text"],
          ["stage_entered_at", "timestamptz"],
          ["last_activity_at", "timestamptz"],
          ["version", "int"],
          ["created_at", "timestamptz"],
          ["updated_at", "timestamptz"],
        ],
        jobs,
      ),
    )

    const steps = fresh.flatMap((j) =>
      (data.checklistByJob.get(j.id) ?? []).map((c, position) => ({
        id: c.id,
        job_id: j.id,
        user_id: userId,
        position,
        label: c.label.normalize("NFC"),
        done: c.done,
      })),
    )
    add(
      totals,
      "job_steps",
      await insertRows(
        client,
        "job_steps",
        [
          ["id", "uuid"],
          ["job_id", "uuid"],
          ["user_id", "uuid"],
          ["position", "int"],
          ["label", "text"],
          ["done", "boolean"],
        ],
        steps,
      ),
    )
    const rounds = fresh
      .filter((j) => j.interview_at)
      .map((j) => ({
        id: uuidV5(`v1-interview:${j.id}`),
        job_id: j.id,
        user_id: userId,
        round: 1,
        starts_at: j.interview_at,
      }))
    add(
      totals,
      "job_interviews",
      await insertRows(
        client,
        "job_interviews",
        [
          ["id", "uuid"],
          ["job_id", "uuid"],
          ["user_id", "uuid"],
          ["round", "int"],
          ["starts_at", "timestamptz"],
        ],
        rounds,
      ),
    )

    const favorites = [
      ...oldJobs
        .filter((j) => j.starred)
        .map((j) => ({ target_id: j.id, kind: "job", at: j.updated_at })),
      ...[...paperIds]
        .filter((id) => data.papers.get(id).is_favorite)
        .map((id) => ({ target_id: id, kind: "paper", at: data.papers.get(id).updated_at })),
    ].map((f) => ({
      user_id: userId,
      target_id: f.target_id,
      kind: f.kind,
      favorited_at: f.at,
      version: 1,
    }))
    add(
      totals,
      "favorites",
      await insertRows(
        client,
        "favorites",
        [
          ["user_id", "uuid"],
          ["target_id", "uuid"],
          ["kind", "text"],
          ["favorited_at", "timestamptz"],
          ["version", "int"],
        ],
        favorites,
      ),
    )
    await client.query("commit")
    totals.people++
    totals.papers += papers.length
    totals.jobs += oldJobs.length
    for (const id of oldIds) totals.accounts.add(id)
  } catch (e) {
    await client.query("rollback")
    throw new Error(`importing ${person.email}: ${e.message}`)
  }
}

const groupBy = (rows, key) => {
  const map = new Map()
  for (const r of rows) {
    const list = map.get(r[key]) ?? []
    list.push(r)
    map.set(r[key], list)
  }
  return map
}

async function readAll(path) {
  const rows = []
  for await (const row of readNdjson(path)) rows.push(row)
  return rows
}

export async function importV1(dir, url, { concurrency = 4 } = {}) {
  const manifest = readManifest(dir)
  const users = await readAll(join(dir, "users.ndjson"))
  const jobs = await readAll(join(dir, "jobs.ndjson"))
  const checklist = await readAll(join(dir, "checklist.ndjson"))
  const paperRows = await readAll(join(dir, "papers.ndjson"))
  const data = {
    papers: new Map(paperRows.map((p) => [p.id, p])),
    papersByUser: new Map(
      [...groupBy(paperRows, "user_id")].map(([k, v]) => [k, v.map((p) => p.id)]),
    ),
    jobsByUser: groupBy(jobs, "user_id"),
    checklistByJob: groupBy(checklist, "job_id"),
  }

  const pool = new pg.Pool({
    connectionString: url,
    max: concurrency,
    application_name: "opencv-cutover-import",
  })
  const tables = await pool.query(
    "select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name = any($1)",
    [["user", "user_clock", "papers", "jobs", "job_steps", "job_interviews", "favorites"]],
  )
  if (tables.rows[0].n !== 7) {
    await pool.end()
    throw new Error(
      "the new schema is missing: deploy the app on this database once so its migrations run",
    )
  }
  const stage = await pool.query("select enum_range(null::job_stage)::text[] as stages")
  if (stage.rows[0].stages.join() !== STAGE_IDS.join())
    throw new Error("job_stage differs from this checkout")

  const importedAt = new Date().toISOString()
  const totals = {
    people: 0,
    accounts: new Set(),
    papers: 0,
    jobs: 0,
    inserted: {
      users: 0,
      user_clock: 0,
      papers: 0,
      jobs: 0,
      job_steps: 0,
      job_interviews: 0,
      favorites: 0,
    },
    fellBack: 0,
    unknownStage: 0,
    dropped: {},
    replayFailed: [],
  }
  const queue = [...groupPeople(users).values()]
  const started = performance.now()
  try {
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        const client = await pool.connect()
        try {
          for (let person = queue.shift(); person; person = queue.shift())
            await importPerson(client, person, data, importedAt, totals)
        } finally {
          client.release()
        }
      }),
    )
  } finally {
    await pool.end()
  }
  const ms = performance.now() - started
  const rows = Object.values(totals.inserted).reduce((a, b) => a + b, 0)
  return {
    exportedAt: manifest.exportedAt,
    people: totals.people,
    accounts: totals.accounts.size,
    papers: totals.papers,
    jobs: totals.jobs,
    orphanPapers: paperRows.length - totals.papers - totals.replayFailed.length,
    orphanJobs: jobs.length - totals.jobs,
    inserted: totals.inserted,
    changedRows: rows,
    fellBack: totals.fellBack,
    unknownStage: totals.unknownStage,
    dropped: totals.dropped,
    replayFailed: totals.replayFailed,
    ms: Math.round(ms),
    rowsPerSecond: rows > 0 ? Math.round(rows / (ms / 1000)) : 0,
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dir = arg("in")
  const db = arg("db") ?? process.env.DATABASE_URL
  if (!dir || !db) {
    console.error(
      "usage: node scripts/cutover/import-v1.mjs --in <export-dir> --db <new database url>",
    )
    process.exit(2)
  }
  const result = await importV1(dir, db, { concurrency: Number(arg("concurrency") ?? 4) })
  console.log(JSON.stringify(result))
  process.exit(result.replayFailed.length > 0 ? 1 : 0)
}
