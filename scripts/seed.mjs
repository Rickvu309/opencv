// Seeds a fixture from tests/fixtures through the real log-in, command and step-log paths.
// Apply fixtures (apply-*.json) write their jobs through the dev-only /api/dev/jobs route,
// because no command can replay a job's history with past dates.
// It prints the session cookie like dev-login, since a second code inside the resend
// cooldown would be bound to this script's browser.
// usage: pnpm seed <fixture> [--count N] [--url http://localhost:8080]
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolveJobs } from "../tests/fixtures/apply.ts"

const args = process.argv.slice(2)
const fixture = args.find((arg) => !arg.startsWith("--") && !/^\d+$/.test(arg))
const flag = (name) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? args[at + 1] : undefined
}
const base =
  flag("url") ??
  process.env.E2E_BASE_URL ??
  process.env.APP_URL ??
  `http://localhost:${process.env.PORT ?? 8080}`

if (!fixture) {
  console.error("usage: pnpm seed <fixture> [--count N] [--url http://localhost:8080]")
  process.exit(2)
}

let data
try {
  data = JSON.parse(readFileSync(new URL(`../tests/fixtures/${fixture}.json`, import.meta.url)))
} catch {
  console.error(`no fixture "${fixture}" in tests/fixtures`)
  process.exit(1)
}

const jar = new Map()
const clientIp = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`
async function call(path, body) {
  // The e2e stack trusts this header, so each run gets its own per-address code budget.
  const headers = { origin: base, "cf-connecting-ip": clientIp }
  if (jar.size > 0) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ")
  if (body) headers["content-type"] = "application/json"
  const res = await fetch(new URL(path, base), {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";")
    const at = pair.indexOf("=")
    jar.set(pair.slice(0, at), pair.slice(at + 1))
  }
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
  return res.json()
}

await call("/api/login/code", { email: data.email })
const [mail] = await call(`/api/dev/outbox?to=${encodeURIComponent(data.email)}`)
await call("/api/login/verify", { email: data.email, code: mail.code })
await call("/api/me/name", { name: data.name })
await call("/api/me/setup", {})

const command = (name, input) => call(`/api/commands/${name}`, { commandId: randomUUID(), input })

const text = (value) => (value ? [{ type: "text", text: value.normalize("NFC") }] : undefined)
const node = (type, content, attrs = {}) => ({
  type,
  attrs: { id: randomUUID(), ...attrs },
  ...(content ? { content } : {}),
})
const paragraph = (value) => node("paragraph", text(value))
const bullets = (items) =>
  node(
    "list",
    items.map((item) => node("listItem", [paragraph(item)])),
    { style: "bullet" },
  )

/** A CV in styled lines: name, contact, then each section title, entry line and its bullets. */
function body(paper) {
  if (paper.kind === "letter") return paper.paragraphs.map(paragraph)
  const line = (style, value) => node("paragraph", text(value), { style })
  const gray = { type: "color", attrs: { token: "gray" } }
  const entryLine = (entry) =>
    node(
      "paragraph",
      [
        ...(text(entry.title) ?? []),
        ...(entry.date ? [{ type: "text", text: `\u2002${entry.date}`, marks: [gray] }] : []),
      ],
      { style: "h3" },
    )
  return [
    line("title", paper.name),
    line("subtitle", paper.contact),
    ...paper.sections.flatMap((section) => [
      line("h1", section.title),
      ...(section.entries ?? []).flatMap((entry) => [
        entryLine(entry),
        ...(entry.bullets?.length ? [bullets(entry.bullets)] : []),
      ]),
      ...(section.paragraphs ?? []).map(paragraph),
    ]),
  ]
}

/** ProseMirror's size of a JSON node: text length, or 2 plus its children. */
const size = (json) =>
  json.type === "text"
    ? json.text.length
    : 2 + (json.content ?? []).reduce((n, c) => n + size(c), 0)

const papers = data.papers ?? []
const count = Number(flag("count") ?? papers.length)
// A fixture's `cvs` link to a written Paper of the same title instead of an empty one.
const cvIds = new Map()
for (let i = 0; i < count; i++) {
  const paper = papers[i % papers.length]
  const round = Math.floor(i / papers.length)
  const title = round === 0 ? paper.title : `${paper.title} ${round + 1}`
  const { result } = await command("paper.create", { kind: paper.kind, title })
  if (paper.kind === "cv" && !cvIds.has(title)) cvIds.set(title, result.paperId)
  const current = await call(`/api/paper/${result.paperId}`)
  const to = (current.doc.content ?? []).reduce((n, c) => n + size(c), 0)
  const step = { stepType: "replace", from: 0, to, slice: { content: body(paper) } }
  await call(`/api/paper/${result.paperId}/steps`, {
    version: current.docVersion,
    clientId: "seed",
    steps: [{ seq: 0, step }],
  })
}
let jobs = 0
if (data.jobs) {
  for (const title of data.cvs ?? []) {
    if (cvIds.has(title)) continue
    const { result } = await command("paper.create", { kind: "cv", title })
    cvIds.set(title, result.paperId)
  }
  // A fixture job past Maybe? was sent with the CV it links.
  const resolved = resolveJobs(data, new Date().toISOString()).map(({ cv, ...job }) => ({
    ...job,
    cvPaperId: cv ? cvIds.get(cv) : null,
    sentPaperId: cv && job.appliedOn ? cvIds.get(cv) : null,
  }))
  const { jobIds } = await call("/api/dev/jobs", { jobs: resolved })
  jobs = jobIds.length
  for (const title of data.deletedCvs ?? []) {
    await command("paper.delete", { paperId: cvIds.get(title) })
  }
}

const [name, value] = [...jar].find(([key]) => key.endsWith("session_token")) ?? []
console.log(
  JSON.stringify({
    fixture,
    email: data.email,
    papers: count,
    jobs,
    cookie: { name, value, url: base },
  }),
)
