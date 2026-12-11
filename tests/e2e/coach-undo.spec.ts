import { randomUUID } from "node:crypto"
import { type APIRequestContext, type Page, expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

const LUMIERE_JOB = "Lumière · Marketing intern"
const NAMI_JOB = "Nami Labs · Brand intern"
const LUMIERE = `Move ${LUMIERE_JOB} to Applied`
const NAMI = `Move ${NAMI_JOB} to Applied`
const CLOSED = "Closed because you undid this run's changes."
const UNDONE = "Approved, then undone. The job moved back."

async function seed(api: APIRequestContext, headers: Record<string, string>, who: string) {
  await logIn(api, `${who}-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })
  const at = new Date().toISOString()
  const job = (number: number, role: string, company: string) => ({
    number,
    stage: "maybe",
    role,
    company,
    createdAt: at,
    stageEnteredAt: at,
    lastActivityAt: at,
  })
  const res = await api.post("/api/dev/jobs", {
    headers,
    data: { jobs: [job(12, "Marketing intern", "Lumière"), job(14, "Brand intern", "Nami Labs")] },
  })
  expect(res.ok()).toBe(true)
}

async function stages(api: APIRequestContext, headers: Record<string, string>) {
  const res = await api.post("/api/reads/board.read", { headers, data: { input: {} } })
  const board = (await res.json()) as { cards: { number: number; stage: string }[] }
  return Object.fromEntries(board.cards.map((c) => [c.number, c.stage]))
}

async function ask(page: Page, text: string) {
  await page.goto("/home")
  await page.getByRole("textbox", { name: "Ask Coach anything" }).fill(text)
  await page.keyboard.press("Enter")
  await page.waitForURL(/\/chats\/[0-9a-f-]{36}$/u)
  return page.url().split("/").at(-1)!
}

const card = (page: Page, summary: string) =>
  page.locator("div").filter({ hasText: summary }).last()

async function proposalIds(api: APIRequestContext, chatId: string) {
  const res = await api.get(`/api/coach/chats/${chatId}`)
  const detail = (await res.json()) as {
    items: {
      run: { view: { proposals: { proposalId: string; copy: { job: string | null } }[] } } | null
    }[]
  }
  const proposals = detail.items.flatMap((i) => i.run?.view.proposals ?? [])
  return Object.fromEntries(proposals.map((p) => [p.copy.job, p.proposalId]))
}

test("Undo changes closes the run's waiting Proposal, so a late Approve moves nothing", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  const api = page.request
  await seed(api, headers, "coach-undo")
  const chatId = await ask(page, "Tidy my board.")
  await expect(page.getByText(/I moved Nami Labs to Not now/u)).toBeVisible()
  await expect(card(page, LUMIERE).getByRole("button", { name: "Approve" })).toBeVisible()
  expect(await stages(api, headers)).toEqual({ 12: "maybe", 14: "not_now" })

  await page.getByRole("button", { name: "Undo changes" }).click()
  await expect(page.getByText("Undid 1 change.", { exact: true })).toBeVisible()
  await expect(card(page, LUMIERE).getByText(CLOSED)).toBeVisible()
  await expect(card(page, LUMIERE).getByRole("button", { name: "Approve" })).toHaveCount(0)
  expect(await stages(api, headers)).toEqual({ 12: "maybe", 14: "maybe" })

  // The verifier's path: an Approve that reaches the server after the undo.
  const ids = await proposalIds(api, chatId)
  const late = await api.post(`/api/coach/proposals/${ids[LUMIERE_JOB]}/approve`, { headers })
  expect(late.status()).toBe(409)
  expect(await late.json()).toEqual({ status: "expired" })
  expect(await stages(api, headers)).toEqual({ 12: "maybe", 14: "maybe" })

  await page.reload()
  await expect(card(page, LUMIERE).getByText(CLOSED)).toBeVisible()
  await expect(page.getByRole("button", { name: "Changes undone" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "Undo changes" })).toHaveCount(0)
})

test("one Proposal approved before Undo changes reverts, the other closes after", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  const api = page.request
  await seed(api, headers, "coach-undo-two")
  const chatId = await ask(page, "Mark both jobs as applied.")
  await expect(card(page, NAMI).getByRole("button", { name: "Approve" })).toBeVisible()

  await card(page, LUMIERE).getByRole("button", { name: "Approve" }).click()
  await expect(card(page, LUMIERE).getByText("Approved. The job moved.")).toBeVisible()
  expect(await stages(api, headers)).toEqual({ 12: "applied", 14: "maybe" })

  await page.getByRole("button", { name: "Undo changes" }).click()
  await expect(page.getByText("Undid 1 change.", { exact: true })).toBeVisible()
  await expect(card(page, NAMI).getByText(CLOSED)).toBeVisible()
  await expect(card(page, LUMIERE).getByText(UNDONE)).toBeVisible()
  expect(await stages(api, headers)).toEqual({ 12: "maybe", 14: "maybe" })

  const ids = await proposalIds(api, chatId)
  const late = await api.post(`/api/coach/proposals/${ids[NAMI_JOB]}/approve`, { headers })
  expect(await late.json()).toEqual({ status: "expired" })
  const again = await api.post(`/api/coach/runs/${await runOf(api, chatId)}/undo`, { headers })
  expect(await again.json()).toEqual({ undone: 1, alreadyResolved: 0 })
  expect(await stages(api, headers)).toEqual({ 12: "maybe", 14: "maybe" })

  await page.reload()
  await expect(card(page, NAMI).getByText(CLOSED)).toBeVisible()
  await expect(card(page, LUMIERE).getByText(UNDONE)).toBeVisible()
  await expect(page.getByRole("button", { name: "Changes undone" })).toBeDisabled()
})

async function runOf(api: APIRequestContext, chatId: string) {
  const res = await api.get(`/api/coach/chats/${chatId}`)
  const detail = (await res.json()) as { items: { run: { id: string } | null }[] }
  return detail.items.flatMap((i) => (i.run ? [i.run.id] : []))[0]!
}
