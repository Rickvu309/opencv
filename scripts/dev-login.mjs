// Logs an email in through the real code path and prints the session cookie.
// It reads the code from /api/dev/outbox, which exists only locally and on previews with MAIL_TRANSPORT=log.
const args = process.argv.slice(2)
const email = args
  .find((arg) => !arg.startsWith("--"))
  ?.trim()
  .toLowerCase()
const urlFlag = args.indexOf("--url")
const base =
  (urlFlag >= 0 ? args[urlFlag + 1] : undefined) ??
  process.env.E2E_BASE_URL ??
  process.env.APP_URL ??
  `http://localhost:${process.env.PORT ?? 8080}`

if (!email?.includes("@")) {
  console.error("usage: pnpm dev-login <email> [--url http://localhost:8080]")
  process.exit(2)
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
  return res
}

const sent = await call("/api/login/code", { email })
if (!sent.ok && sent.status !== 429) {
  console.error(`sending the code failed: ${sent.status} ${await sent.text()}`)
  process.exit(1)
}
const outbox = await call(`/api/dev/outbox?to=${encodeURIComponent(email)}`)
if (!outbox.ok) {
  console.error("no outbox: the server must run locally or on a preview with MAIL_TRANSPORT=log")
  process.exit(1)
}
const [mail] = await outbox.json()
if (!mail?.code) {
  console.error(`no code was logged for ${email}`)
  process.exit(1)
}
const verified = await call("/api/login/verify", { email, code: mail.code })
if (!verified.ok) {
  console.error(`verifying the code failed: ${verified.status} ${await verified.text()}`)
  process.exit(1)
}
const { next } = await verified.json()
const [name, value] = [...jar].find(([key]) => key.endsWith("session_token")) ?? []
console.log(JSON.stringify({ email, next, cookie: { name, value, url: base } }))
console.error(`logged in ${email}; next is ${next}`)
console.error(`agent-browser cookies set ${name} '${value}' --url ${base}`)
