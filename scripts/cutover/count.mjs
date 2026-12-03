// Counts the people, Papers and jobs in the archive/v1 database, read-only.
//
//   node scripts/cutover/count.mjs --db "$V1_DATABASE_URL" [--runbook docs/runbook-cutover.md]
//
// Prints the counts as JSON. With --runbook it also writes them between the runbook's
// `v1-counts` markers, so the go or no-go call is made on numbers in the runbook.
import { readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { connectionConfig, emailKey } from "./common.mjs"

export const V1_SCHEMA = "opencv_app"

/** A client whose every transaction is read-only, so nothing here can write to the old database. */
export async function readOnlyClient(url, name) {
  const client = new pg.Client({
    ...connectionConfig(url, name),
    options: "-c default_transaction_read_only=on",
  })
  await client.connect()
  return client
}

/** @param {{ client?: { query: Function } }} [options] a client to use instead of `url`. */
export async function countV1(url, { client: given } = {}) {
  const client = given ?? (await readOnlyClient(url, "opencv-cutover-count"))
  try {
    await client.query("begin isolation level repeatable read read only")
    const s = `"${V1_SCHEMA}"`
    const {
      rows: [totals],
    } = await client.query(`
      select
        (select count(*) from ${s}."user")::int as users,
        (select count(*) from ${s}.paper_docs)::int as papers,
        (select count(*) from ${s}.paper_docs where user_id not in (select id from ${s}."user"))::int as orphan_papers,
        (select count(*) from ${s}.paper_changes c join ${s}.paper_docs d on d.id = c.doc_id
          where c.from_version >= d.snapshot_version)::int as paper_changes,
        (select count(*) from ${s}.jobs)::int as jobs,
        (select count(*) from ${s}.jobs where user_id not in (select id from ${s}."user"))::int as orphan_jobs,
        (select count(*) from ${s}.job_checklist)::int as checklist_items`)
    const { rows: emails } = await client.query(`select email from ${s}."user"`)
    const { rows: stages } = await client.query(
      `select stage, count(*)::int as n from ${s}.jobs group by stage order by stage`,
    )
    await client.query("rollback")
    const { users, ...rest } = totals
    return {
      users,
      people: new Set(emails.map((r) => emailKey(r.email))).size,
      ...rest,
      jobsByStage: Object.fromEntries(stages.map((r) => [r.stage, r.n])),
      rows: totals.users + totals.papers + totals.jobs + totals.checklist_items,
    }
  } finally {
    if (!given) await client.end()
  }
}

const START = "<!-- v1-counts:start -->"
const END = "<!-- v1-counts:end -->"

export function countsTable(counts, at = new Date().toISOString()) {
  const stages = Object.entries(counts.jobsByStage)
    .map(([stage, n]) => `${stage} ${n}`)
    .join(", ")
  return [
    `Counted ${at} by \`count.mjs\`.`,
    "",
    "| What | Count |",
    "| --- | --- |",
    `| Accounts (\`user\` rows) | ${counts.users} |`,
    `| People (distinct emails, the accounts the import creates) | ${counts.people} |`,
    `| Papers | ${counts.papers} |`,
    `| Paper changes after the last snapshot | ${counts.paper_changes} |`,
    `| Jobs | ${counts.jobs} (${stages || "none"}) |`,
    `| Checklist items | ${counts.checklist_items} |`,
    `| Papers and jobs with no account | ${counts.orphan_papers} and ${counts.orphan_jobs} |`,
  ].join("\n")
}

export function writeCounts(path, counts) {
  const text = readFileSync(path, "utf8")
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  if (start < 0 || end < start) throw new Error(`${path} has no ${START} ... ${END} block`)
  writeFileSync(
    path,
    `${text.slice(0, start + START.length)}\n\n${countsTable(counts)}\n\n${text.slice(end)}`,
  )
}

export function arg(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at >= 0 ? process.argv[at + 1] : undefined
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const db = arg("db") ?? process.env.V1_DATABASE_URL
  if (!db) {
    console.error("usage: node scripts/cutover/count.mjs --db <archive/v1 url> [--runbook <path>]")
    process.exit(2)
  }
  const started = performance.now()
  const counts = await countV1(db)
  const runbook = arg("runbook")
  if (runbook) writeCounts(runbook, counts)
  console.log(JSON.stringify({ ...counts, ms: Math.round(performance.now() - started) }))
}
