import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

test("lane 8: + on the Coach home adds a Paper and jobs, and the new chat's run gets them", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  const api = page.request
  await logIn(api, `coach-attach-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })
  const created = await api.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv", title: "Junior Marketing CV" } },
  })
  const { paperId } = ((await created.json()) as { result: { paperId: string } }).result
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
  const jobs = await api.post("/api/dev/jobs", {
    headers,
    data: { jobs: [job(12, "Marketing intern", "Lumière"), job(14, "Brand intern", "Nami Labs")] },
  })
  expect(jobs.ok()).toBe(true)

  await page.goto("/home")
  await expect(page.getByRole("heading", { name: "Make a great CV" })).toBeVisible()
  const pick = async (submenu: string, item: string) => {
    await page.getByRole("button", { name: "Attach a file" }).click()
    await page.getByRole("menuitem", { name: submenu }).click()
    await page.getByRole("menu", { name: submenu }).getByRole("menuitem", { name: item }).click()
    await expect(page.getByRole("menu")).toHaveCount(0)
  }
  await pick("Add from Paper", "Junior Marketing CV")
  await pick("Add a job from Apply", "12 Marketing intern, Lumière")
  await pick("Add a job from Apply", "14 Brand intern, Nami Labs")
  const chips = page.getByRole("list", { name: "Context" }).getByRole("listitem")
  await expect(chips).toHaveText([
    "Junior Marketing CV",
    "12  Marketing intern, Lumière",
    "14  Brand intern, Nami Labs",
  ])

  const sent = page.waitForRequest(
    (req) => req.method() === "POST" && /\/api\/coach\/chats\/[^/]+\/messages$/u.test(req.url()),
  )
  await page.getByRole("textbox", { name: "Ask Coach anything" }).fill("What do you see attached?")
  await page.keyboard.press("Enter")
  expect((await sent).postDataJSON().context).toEqual({
    paperId,
    jobNumbers: [12, 14],
    writing: { length: "one-page" },
  })

  await page.waitForURL(/\/chats\/[0-9a-f-]{36}$/u)
  await expect(
    page.getByText("You attached Junior Marketing CV and jobs #12, #14.", { exact: true }),
  ).toBeVisible()
})
