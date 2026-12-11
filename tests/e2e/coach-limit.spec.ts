import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import { type APIRequestContext, expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

const STOPPED =
  /^Stopped because your Weekly limit is nearly used; it resets \w+day at \d{1,2}:\d{2}\.$/u

/** Records spend and, like a reply streaming in another tab, a live hold of `holdMicros`. */
async function use(
  api: APIRequestContext,
  headers: Record<string, string>,
  costMicros: number,
  holdMicros?: number,
) {
  const res = await api.post("/api/dev/coach/usage", { headers, data: { costMicros, holdMicros } })
  expect(res.ok()).toBe(true)
}

test("a run, a capture and an import stopped below the Weekly limit say why and when it resets", async ({
  page,
  baseURL,
}) => {
  const api = page.request
  const headers = { origin: baseURL! }
  await logIn(api, `limit-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })

  // 93% spent and a 150,000 µ$ reply streaming elsewhere: the run starts, its turn can't.
  await use(api, headers, 465_000, 150_000)
  await page.goto("/home")
  await page.getByRole("textbox", { name: "Ask Coach anything" }).fill("Write me a long plan.")
  await page.keyboard.press("Enter")
  await page.waitForURL(/\/chats\/[0-9a-f-]{36}$/u)
  await expect(page.getByText(STOPPED)).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Ask Coach anything" })).toBeEnabled()
  const usage = (await (await api.get("/api/coach/usage")).json()) as {
    percent: number
    reached: boolean
  }
  expect(usage).toMatchObject({ percent: 93, reached: false })
  await page.screenshot({ path: test.info().outputPath("b5d-run.png") })

  // 99.8% with the same hold live: 1,000 µ$ of room can't pay for a capture or an import.
  await use(api, headers, 34_000)
  await page.goto("/apply")
  await page.getByRole("button", { name: "Add a job" }).click()
  await page.getByLabel("Role").fill("Brand intern")
  await page
    .getByLabel("Job link")
    .fill("Kite Studio is hiring a Brand intern in Ho Chi Minh City.")
  await page.getByLabel("Role").focus()
  await expect(page.getByRole("status").filter({ hasText: STOPPED })).toBeVisible()
  await expect(page.getByLabel("Role")).toHaveValue("Brand intern")
  await page.screenshot({ path: test.info().outputPath("b5d-capture.png") })

  const created = await api.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv" } },
  })
  const { paperId } = ((await created.json()) as { result: { paperId: string } }).result
  await page.goto(`/cvs/${paperId}/edit`)
  await page.locator(".paper-editable").waitFor()
  await page.locator("button[aria-pressed][aria-label=Coach]").click()
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Turn my old CV into a Paper" }).click(),
  ])
  await chooser.setFiles(fileURLToPath(new URL("../fixtures/import/old-cv.pdf", import.meta.url)))
  await expect(page.getByText(STOPPED)).toBeVisible()
  await page.screenshot({ path: test.info().outputPath("b5d-import.png") })
})
