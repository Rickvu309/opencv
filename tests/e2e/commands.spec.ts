import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { logIn, sessionCookie } from "./login.ts"

let headers: Record<string, string> = {}
test.beforeEach(async ({ request }) => {
  await logIn(request, `commands-${randomUUID()}@example.test`)
  headers = { cookie: await sessionCookie(request) }
})
const command = (name: string, input: unknown, commandId = randomUUID()) => ({
  path: `/api/commands/${name}`,
  data: { commandId, input },
})

test("note.set replays one command id, refuses a changed input and undoes on Postgres", async ({
  request,
}) => {
  const create = command("note.set", { text: "previous" })
  const created = await (await request.post(create.path, { headers, data: create.data })).json()
  const noteId = created.result.noteId

  const change = command("note.set", { noteId, text: "next" })
  const first = await request.post(change.path, { headers, data: change.data })
  const second = await request.post(change.path, { headers, data: change.data })
  expect(second.headers()["x-replayed"]).toBe("true")
  expect(await second.text()).toBe(await first.text())
  const { receiptId } = await first.json()

  const mismatch = await request.post(change.path, {
    headers,
    data: { ...change.data, input: { noteId, text: "x" } },
  })
  expect(mismatch.status()).toBe(422)

  const undo = command("receipt.undo", { receiptId })
  expect((await request.post(undo.path, { headers, data: undo.data })).status()).toBe(200)
  const note = await request.post("/api/reads/note.get", { headers, data: { input: { noteId } } })
  expect(await note.json()).toMatchObject({ text: "previous" })
})

test("a command sends a pulse through LISTEN", async ({ baseURL, request }) => {
  const abort = new AbortController()
  const res = await fetch(`${baseURL}/api/pulse`, { headers, signal: abort.signal })
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  await reader.read()

  const sent = command("note.set", { title: "Pulse" })
  const { board } = await (await request.post(sent.path, { headers, data: sent.data })).json()

  let text = ""
  while (!text.includes("event: pulse")) {
    const chunk = await reader.read()
    if (chunk.done) break
    text += chunk.value
  }
  abort.abort()
  expect(text).toContain(JSON.stringify({ kind: "clock", version: board.version }))
})
