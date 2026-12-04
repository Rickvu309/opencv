import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

test("the library creates, renames, finds, duplicates and deletes Papers", async ({
  page,
  baseURL,
}) => {
  const api = page.request
  const headers = { origin: baseURL! }
  await logIn(api, `paper-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })

  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  await page.goto("/paper")
  const papers = page.getByRole("list", { name: "Papers" })
  await expect(papers.getByRole("listitem")).toHaveCount(1)
  await papers.getByRole("button", { name: "New paper" }).click()
  await expect(papers.getByRole("link", { name: "Untitled paper" })).toBeVisible()
  await page.reload()
  await expect(papers.getByRole("link", { name: "Untitled paper" })).toBeVisible()

  await papers.getByRole("button", { name: "More for Untitled paper" }).click()
  const menu = page.getByRole("menu")
  for (const item of ["Open", "Rename", "Duplicate", "Download PDF", "Delete"]) {
    await expect(menu.getByRole("menuitem", { name: item })).toBeVisible()
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    menu.getByRole("menuitem", { name: "Download PDF" }).click(),
  ])
  expect(download.suggestedFilename()).toBe("Untitled paper.pdf")
  await expect(page.getByText("Untitled paper.pdf downloaded")).toBeVisible()
  await papers.getByRole("button", { name: "More for Untitled paper" }).click()
  await menu.getByRole("menuitem", { name: "Rename" }).click()
  const title = papers.getByRole("textbox", { name: "Paper title" })
  await title.fill("CV Thực tập Nguyễn")
  await title.press("Enter")
  await expect(papers.getByRole("link", { name: "CV Thực tập Nguyễn" })).toBeVisible()

  await papers.getByRole("button", { name: "More for CV Thực tập Nguyễn" }).click()
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await expect(papers.getByRole("link", { name: "Copy of CV Thực tập Nguyễn" })).toBeVisible()

  await page.getByRole("button", { name: "Search papers" }).click()
  await page.getByRole("searchbox", { name: "Search papers" }).fill("nguyen")
  await expect(page.getByText("2 results for “nguyen”")).toBeVisible()
  await expect(page).toHaveURL(/\?q=nguyen$/)
  await page.getByRole("searchbox", { name: "Search papers" }).fill("portfolio")
  await expect(page.getByText("No results for “portfolio”")).toBeVisible()
  await page.getByRole("button", { name: "Clear", exact: true }).click()
  await expect(papers.getByRole("listitem")).toHaveCount(3)

  await papers.getByRole("button", { name: "More for Copy of CV Thực tập Nguyễn" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  const dialog = page.getByRole("dialog", { name: "Delete this paper?" })
  await expect(dialog).toContainText("This can't be undone.")
  await dialog.getByRole("button", { name: "Delete" }).click()
  await expect(papers.getByRole("listitem")).toHaveCount(2)
  await page.reload()
  await expect(papers.getByRole("link", { name: "Copy of CV Thực tập Nguyễn" })).toHaveCount(0)

  await papers.getByRole("link", { name: "CV Thực tập Nguyễn" }).click()
  await expect(page).toHaveURL(/\/paper\/[0-9a-f-]{36}$/)
  await expect(page.getByRole("heading", { name: "CV Thực tập Nguyễn" })).toBeVisible()
  expect(errors).toEqual([])
})

test("the step log answers behind, retries and reused seqs, and refuses NFD text", async ({
  page,
  baseURL,
}) => {
  const api = page.request
  const headers = { origin: baseURL! }
  await logIn(api, `steps-${randomUUID()}@example.test`)
  const created = await api.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "letter" } },
  })
  const { paperId } = ((await created.json()) as { result: { paperId: string } }).result
  const typed = (text: string) => ({
    stepType: "replace",
    from: 1,
    to: 1,
    slice: { content: [{ type: "text", text }] },
  })
  const post = (version: number, text: string, clientId = "tab") =>
    api.post(`/api/paper/${paperId}/steps`, {
      headers,
      data: { version, clientId, steps: [{ seq: version, step: typed(text) }] },
    })

  const accepted = { status: "accepted", version: 1 }
  expect(await (await post(0, "Dear Hiring Team")).json()).toEqual(accepted)
  const retry = await post(0, "Dear Hiring Team")
  expect(retry.status()).toBe(200)
  expect(await retry.json()).toEqual(accepted)
  const reused = await post(0, "Again")
  expect(reused.status()).toBe(409)
  expect(await reused.json()).toMatchObject({ code: "seq_reused" })

  const behind = await post(0, "Again", "other-tab")
  expect(behind.status()).toBe(409)
  expect(await behind.json()).toMatchObject({
    status: "behind",
    version: 1,
    steps: [{ version: 1 }],
  })
  const nfd = await post(1, "Nguyễn".normalize("NFD"))
  expect(nfd.status()).toBe(422)
  expect(await nfd.json()).toMatchObject({ status: "refused", code: "not_nfc" })
})
