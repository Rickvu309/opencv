// Builds a synthetic archive/v1 database for cutover dry runs: archive/v1's own migrations,
// then fake people (`@example.test`), jobs in every old stage, and Papers made from the
// archive/v1 Paper corpus, some with a step log after their snapshot and some stored as NFD.
//
//   node scripts/cutover/seed-v1.mjs --db postgres://v1:v1@127.0.0.1:22192/opencv_v1 [--people 2000]
//
// It reads the migrations with `git show archive/v1:...`, so the tag must be fetched. It
// refuses any database that is not on this machine.
import { execFileSync } from "node:child_process"
import { readFileSync, readdirSync } from "node:fs"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { Node } from "prosemirror-model"
import { Transform } from "prosemirror-transform"
import { effectiveHost } from "./common.mjs"
import { arg } from "./count.mjs"
import { v1Schema } from "./convert-papers.mjs"

const CORPUS = new URL("fixtures/paper-corpus/", import.meta.url)

/** archive/v1's Paper corpus fixtures: ten English and ten Vietnamese CVs as blocks. */
export function corpus() {
  return readdirSync(CORPUS)
    .filter((f) => f.endsWith(".expected.json"))
    .sort()
    .map((f) => ({
      id: f.replace(".expected.json", ""),
      ...JSON.parse(readFileSync(new URL(f, CORPUS), "utf8")),
    }))
}

/** A text block's runs, with each corpus link as a link mark on its text. */
function runs(text, links = []) {
  const out = []
  let rest = text
  for (const link of links) {
    const at = rest.indexOf(link.text)
    if (at < 0) continue
    if (at > 0) out.push({ type: "text", text: rest.slice(0, at) })
    out.push({
      type: "text",
      text: link.text,
      marks: [{ type: "link", attrs: { href: link.href } }],
    })
    rest = rest.slice(at + link.text.length)
  }
  if (rest) out.push({ type: "text", text: rest })
  return out
}

/** A corpus fixture as archive/v1 stored a Paper: one flat doc of text blocks, tables and images. */
export function v1DocFromCorpus(
  fixture,
  map = (t) => t,
  fileId = "00000000-0000-4000-8000-000000000001",
) {
  let n = 0
  const id = () => `${fixture.id}-${n++}`
  const content = fixture.blocks.map((b) => {
    if (b.kind === "table")
      return {
        type: "table",
        attrs: { id: id(), columnsMpt: b.rows[0].map(() => 100_000), borders: "none" },
        content: b.rows.map((row) => ({
          type: "table_row",
          content: row.map((cell) => ({ type: "table_cell", content: runs(map(cell)) })),
        })),
      }
    if (b.kind === "image")
      return {
        type: "image",
        attrs: {
          id: id(),
          fileId,
          widthMpt: 72_000,
          heightMpt: 72_000,
          align: "left",
          alt: b.alt,
        },
      }
    if (b.kind === "pageBreak") return { type: "page_break", attrs: { id: id() } }
    return {
      type: "text_block",
      attrs: {
        id: id(),
        kind: b.kind,
        list: b.list?.kind ?? null,
        level: b.list?.level ?? 0,
        align: "left",
        lineSpacing: null,
        keepWithNext: null,
        rightTabMpt: b.rightTabStop ? b.rightTabStop.positionTwips * 50 : null,
      },
      content: runs(
        map(b.text),
        b.links?.map((l) => ({ ...l, text: map(l.text) })),
      ),
    }
  })
  const margin = 56_693
  const doc = {
    type: "doc",
    attrs: {
      schema: 1,
      template: "classic",
      page: {
        size: "A4",
        orientation: "portrait",
        marginsMpt: { top: margin, right: margin, bottom: margin, left: margin },
      },
    },
    content,
  }
  Node.fromJSON(v1Schema, doc).check()
  return doc
}

/** A seeded generator, so every run builds the same database. */
function random(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Đỗ", "Vũ", "Smith", "Garcia"]
const GIVEN = ["Minh Anh", "Thu Hà", "Quốc Bảo", "Ngọc Ánh", "Đức Huy", "Alex", "Sam", "Linh"]
const ROLES = ["Nhà thiết kế sản phẩm", "Kỹ sư phần mềm", "Data analyst", "Marketing intern"]
const COMPANIES = [
  "Công ty Sương Mai",
  "Lumiere",
  "Hạt Dẻ Studio",
  "Northwind",
  "Cửa Hàng Bến Nghé",
]
const STAGES = ["saved", "saved", "saved", "applied", "applied", "interview", "offer", "closed"]
const ZONES = ["Asia/Ho_Chi_Minh", "Asia/Ho_Chi_Minh", "Asia/Bangkok", "Europe/Berlin", "Not/AZone"]
const START_PAGES = ["apply", "paper", "coach", "inbox"]

function uuid(rand) {
  const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16))
  hex[12] = "4"
  hex[16] = "89ab"[Math.floor(rand() * 4)]
  const h = hex.join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** The host pg will use, `?host=` included, is this machine. */
export function isLocal(url) {
  const host = effectiveHost(url)
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]"
}

function migrations() {
  const files = execFileSync("git", ["ls-tree", "--name-only", "archive/v1", "apps/api/drizzle/"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => f.endsWith(".sql"))
    .sort()
  return files.map((f) => execFileSync("git", ["show", `archive/v1:${f}`], { encoding: "utf8" }))
}

async function insert(client, table, rows) {
  if (rows.length === 0) return
  const columns = Object.keys(rows[0])
  const { rows: types } = await client.query(
    `select column_name, format_type(atttypid, atttypmod) as type
     from information_schema.columns c
     join pg_attribute a on a.attrelid = ('opencv_app.' || quote_ident(c.table_name))::regclass
       and a.attname = c.column_name
     where c.table_schema = 'opencv_app' and c.table_name = $1`,
    [table],
  )
  const typeOf = Object.fromEntries(types.map((t) => [t.column_name, t.type]))
  const defs = columns.map((c) => `"${c}" ${typeOf[c]}`).join(", ")
  const names = columns.map((c) => `"${c}"`).join(", ")
  for (let i = 0; i < rows.length; i += 2_000) {
    await client.query(
      `insert into opencv_app."${table}" (${names}) select ${names} from jsonb_to_recordset($1::jsonb) as r(${defs})`,
      [JSON.stringify(rows.slice(i, i + 2_000))],
    )
  }
}

export async function seedV1(url, people) {
  if (!isLocal(url)) throw new Error("seed-v1 writes only to a database on this machine")
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  const rand = random(19)
  const pick = (list) => list[Math.floor(rand() * list.length)]
  const day = (offset) => new Date(Date.UTC(2026, 7, 21) + offset * 86_400_000).toISOString()
  try {
    await client.query("drop schema if exists opencv_app cascade")
    await client.query("create schema opencv_app")
    for (const sql of migrations()) await client.query(sql)

    const fixtures = corpus()
    const users = []
    const files = []
    const jobs = []
    const checklist = []
    const papers = []
    const changes = []
    for (let p = 0; p < people; p++) {
      const id = `v1user${String(p).padStart(5, "0")}`
      const created = Math.floor(rand() * 90)
      const email =
        p === 1 ? "Person-00000@Example.test" : `person-${String(p).padStart(5, "0")}@example.test`
      users.push({
        id,
        name: p % 50 === 7 ? "" : `${pick(FAMILY)} ${pick(GIVEN)}`,
        email,
        email_verified: true,
        time_zone: pick(ZONES),
        start_page: pick(START_PAGES),
        notify_email: rand() < 0.8,
        notify_browser: rand() < 0.3,
        created_at: day(created),
        updated_at: day(created + 1),
      })

      const photo = uuid(rand)
      files.push({
        id: photo,
        user_id: id,
        name: "photo.png",
        media_type: "image/png",
        byte_size: 1,
        purpose: "photo",
        bytes: "\\x00",
      })
      const ownPapers = []
      for (let k = Math.floor(rand() * 4); k > 0; k--) {
        const fixture = pick(fixtures)
        const nfd = rand() < 0.2
        const snapshot = v1DocFromCorpus(
          fixture,
          nfd ? (t) => t.normalize("NFD") : undefined,
          photo,
        )
        const paperId = uuid(rand)
        const edits = Math.floor(rand() * 4)
        let doc = Node.fromJSON(v1Schema, snapshot)
        for (let v = 0; v < edits; v++) {
          const tr = new Transform(doc)
          tr.insert(1, v1Schema.text(`${pick(["Sửa ", "Edit ", "Ghi chú "])}${v} `))
          changes.push({
            doc_id: paperId,
            from_version: v,
            to_version: v + 1,
            edit_id: `edit-${paperId}-${v}`,
            client_id: "seed",
            origin_kind: "person",
            origin_actor: id,
            steps: tr.steps.map((s) => s.toJSON()),
            inverse: [],
            commands: [],
          })
          doc = tr.doc
        }
        const kind = rand() < 0.8 ? "cv" : "letter"
        papers.push({
          id: paperId,
          user_id: id,
          name: `${kind === "cv" ? "CV" : "Thư xin việc"} ${fixture.id}`,
          kind,
          content_version: edits,
          is_favorite: rand() < 0.2,
          engine: 2,
          head_version: edits,
          snapshot,
          snapshot_version: 0,
          created_at: day(created + 1),
          updated_at: day(created + 2),
        })
        ownPapers.push(paperId)
      }

      for (let k = Math.floor(rand() * 9); k > 0; k--) {
        const jobId = uuid(rand)
        const at = created + 1 + Math.floor(rand() * 60)
        jobs.push({
          id: jobId,
          user_id: id,
          title: pick(ROLES),
          company: pick(COMPANIES),
          stage: pick(STAGES),
          position: `a${k}`,
          location: rand() < 0.5 ? "Thành phố Hồ Chí Minh" : null,
          job_url:
            rand() < 0.6
              ? `https://www.topcv.vn/viec-lam/x-j${1000 + Math.floor(rand() * 40)}.html`
              : null,
          interview_at: rand() < 0.2 ? day(at + 3) : null,
          deadline: rand() < 0.4 ? day(at + 14).slice(0, 10) : null,
          recruiter_name: rand() < 0.3 ? "Chị Lan" : null,
          recruiter_email: rand() < 0.3 ? "lan@example.test" : null,
          cv_doc_id: ownPapers.length > 0 && rand() < 0.5 ? ownPapers[0] : null,
          starred: rand() < 0.15,
          created_at: day(at),
          updated_at: day(at + 2),
        })
        for (let c = Math.floor(rand() * 3); c > 0; c--)
          checklist.push({
            id: uuid(rand),
            job_id: jobId,
            label: `Việc cần làm ${c}`,
            done: rand() < 0.5,
            position: `a${c}`,
          })
      }
    }
    await insert(client, "user", users)
    await insert(client, "files", files)
    await insert(client, "paper_docs", papers)
    await insert(client, "paper_changes", changes)
    await insert(client, "jobs", jobs)
    await insert(client, "job_checklist", checklist)
    return {
      users: users.length,
      papers: papers.length,
      paperChanges: changes.length,
      jobs: jobs.length,
      checklist: checklist.length,
    }
  } finally {
    await client.end()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const db = arg("db")
  if (!db) {
    console.error("usage: node scripts/cutover/seed-v1.mjs --db <local url> [--people 2000]")
    process.exit(2)
  }
  console.log(JSON.stringify(await seedV1(db, Number(arg("people") ?? 2000))))
}
