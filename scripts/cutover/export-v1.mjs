// Dumps what the cutover migrates from the archive/v1 database: accounts, jobs with their
// checklists, and Papers with the changes after each Paper's last snapshot.
//
//   node scripts/cutover/export-v1.mjs --db "$V1_DATABASE_URL" --out <dir> [--freeze]
//   node scripts/cutover/export-v1.mjs --db "$V1_DATABASE_URL" --unfreeze
//
// The export itself runs in one read-only, repeatable-read transaction, so every file is from
// the same moment. --freeze first makes archive/v1 refuse writes to everything but its log-in
// tables, so people can still log in to old.opencv.me and download their data; --unfreeze
// undoes it. Running the export twice writes the same files.
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { connectionConfig } from "./common.mjs"
import { V1_SCHEMA, arg, readOnlyClient } from "./count.mjs"

/** Tables archive/v1 writes on log-in. Everything else is frozen. */
export const LOGIN_TABLES = ["session", "verification", "account", "auth_limit_counters"]

const FREEZE = `
create or replace function "${V1_SCHEMA}".cutover_refuse_write() returns trigger
language plpgsql as $fn$
begin
  raise exception 'opencv moved to https://opencv.me. This copy is read-only.'
    using errcode = 'read_only_sql_transaction';
end
$fn$;
do $do$
declare t text;
begin
  for t in
    select table_name from information_schema.tables
    where table_schema = '${V1_SCHEMA}' and table_type = 'BASE TABLE'
      and table_name <> all (array[${LOGIN_TABLES.map((t) => `'${t}'`).join(", ")}])
  loop
    execute format('drop trigger if exists cutover_read_only on "${V1_SCHEMA}".%I', t);
    execute format(
      'create trigger cutover_read_only before insert or update or delete or truncate on "${V1_SCHEMA}".%I for each statement execute function "${V1_SCHEMA}".cutover_refuse_write()',
      t);
  end loop;
end
$do$;`

const UNFREEZE = `drop function if exists "${V1_SCHEMA}".cutover_refuse_write() cascade;`

async function run(url, sql) {
  const client = new pg.Client(connectionConfig(url, "opencv-cutover-freeze"))
  await client.connect()
  try {
    await client.query(sql)
  } finally {
    await client.end()
  }
}

export const freezeV1 = (url) => run(url, FREEZE)
export const unfreezeV1 = (url) => run(url, UNFREEZE)

const s = `"${V1_SCHEMA}"`
const QUERIES = {
  users: `select id, name, email, email_verified, image, time_zone, start_page, notify_email,
      notify_browser, created_at, updated_at
    from ${s}."user" order by created_at, id`,
  jobs: `select id, user_id, title, company, stage, position, location, job_url, interview_at,
      deadline::text as deadline, recruiter_name, recruiter_email, cv_doc_id, starred,
      created_at, updated_at
    from ${s}.jobs order by user_id, position, id`,
  checklist: `select id, job_id, label, done, position from ${s}.job_checklist
    order by job_id, position, id`,
  papers: `select id, user_id, name, kind, is_favorite, snapshot, snapshot_version, head_version,
      created_at, updated_at
    from ${s}.paper_docs order by id`,
  changes: `select c.doc_id, c.from_version, c.to_version, c.steps
    from ${s}.paper_changes c join ${s}.paper_docs d on d.id = c.doc_id
    where c.from_version >= d.snapshot_version order by c.doc_id, c.from_version`,
}

export async function exportV1(url, out, { frozen = false } = {}) {
  const started = performance.now()
  const client = await readOnlyClient(url, "opencv-cutover-export")
  const data = {}
  try {
    await client.query("begin isolation level repeatable read read only")
    for (const [name, sql] of Object.entries(QUERIES)) data[name] = (await client.query(sql)).rows
    await client.query("rollback")
  } finally {
    await client.end()
  }

  const changes = new Map()
  for (const c of data.changes) {
    const list = changes.get(c.doc_id) ?? []
    list.push({ from: c.from_version, to: c.to_version, steps: c.steps })
    changes.set(c.doc_id, list)
  }
  const files = {
    users: data.users,
    jobs: data.jobs,
    checklist: data.checklist,
    papers: data.papers.map((p) => ({ ...p, changes: changes.get(p.id) ?? [] })),
  }

  mkdirSync(out, { recursive: true })
  const manifest = { exportedAt: new Date().toISOString(), frozen, counts: {}, sha256: {} }
  for (const [name, rows] of Object.entries(files)) {
    const body = rows.map((r) => `${JSON.stringify(r)}\n`).join("")
    const path = join(out, `${name}.ndjson`)
    writeFileSync(`${path}.tmp`, body)
    renameSync(`${path}.tmp`, path)
    manifest.counts[name] = rows.length
    manifest.sha256[name] = createHash("sha256").update(body).digest("hex")
  }
  manifest.counts.paperChanges = data.changes.length
  // import-v1.mjs projects the write freeze from this.
  manifest.ms = Math.round(performance.now() - started)
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}

/** Reads an export's manifest and checks every file against its hash. */
export function readManifest(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"))
  for (const [name, hash] of Object.entries(manifest.sha256)) {
    const body = readFileSync(join(dir, `${name}.ndjson`))
    if (createHash("sha256").update(body).digest("hex") !== hash)
      throw new Error(`${name}.ndjson does not match manifest.json; export again`)
  }
  return manifest
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const db = arg("db") ?? process.env.V1_DATABASE_URL
  const out = arg("out")
  const unfreeze = process.argv.includes("--unfreeze")
  if (!db || (!out && !unfreeze)) {
    console.error(
      "usage: node scripts/cutover/export-v1.mjs --db <archive/v1 url> --out <dir> [--freeze]\n" +
        "       node scripts/cutover/export-v1.mjs --db <archive/v1 url> --unfreeze",
    )
    process.exit(2)
  }
  if (unfreeze) {
    await unfreezeV1(db)
    console.log(JSON.stringify({ unfrozen: true }))
    process.exit(0)
  }
  const frozen = process.argv.includes("--freeze")
  const started = performance.now()
  if (frozen) await freezeV1(db)
  const frozeMs = Math.round(performance.now() - started)
  const manifest = await exportV1(db, out, { frozen })
  console.log(
    JSON.stringify({
      ...manifest.counts,
      frozen,
      frozeMs,
      ms: Math.round(performance.now() - started),
    }),
  )
}
