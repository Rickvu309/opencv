import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { type APIRequestContext, type Page, expect, test } from "@playwright/test"
import type { Instant } from "../../src/domain/time.ts"
import { type ApplyFixture, resolveJobs } from "../fixtures/apply.ts"
import { logIn } from "./login.ts"

const W5_3 = JSON.parse(
  readFileSync(new URL("../fixtures/apply-w5-3.json", import.meta.url), "utf8"),
) as ApplyFixture

/** Logs a named, set-up person in and writes `company`'s jobs, one call each so every job raises the board version. */
async function personWithJobs(
  request: APIRequestContext,
  headers: Record<string, string>,
  name: string,
  company: string,
  count: number,
) {
  await logIn(request, `${randomUUID()}@example.test`)
  await request.post("/api/me/name", { headers, data: { name } })
  await request.post("/api/me/setup", { headers, data: {} })
  // These people start on Apply, so a tab that changes hands lands on the next board.
  const prefs = await request.post("/api/commands/prefs.set", {
    headers,
    data: { commandId: randomUUID(), input: { startPage: "apply" } },
  })
  expect(prefs.status()).toBe(200)
  // Not now starts folded, so the jobs come from stages the board opens.
  const jobs = resolveJobs(W5_3, new Date().toISOString() as Instant)
    .filter((job) => job.stage === "maybe" || job.stage === "applied")
    .slice(0, count)
  for (const { cv: _, ...job } of jobs) {
    const res = await request.post("/api/dev/jobs", {
      headers,
      data: { jobs: [{ ...job, company, cvPaperId: null }] },
    })
    expect(res.status()).toBe(200)
  }
}

test("a tab left on Apply shows the next person's board under their name, never the last person's jobs", async ({
  page,
  context,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  const alice = `Alice Co ${randomUUID().slice(0, 8)}`
  const bao = `Bao Co ${randomUUID().slice(0, 8)}`
  // Alice's board version ends above Bao's, so Bao's first snapshot sits below Alice's floor.
  await personWithJobs(page.request, headers, "Alice Tran", alice, 7)

  await page.goto("/apply")
  const nav = page.getByRole("navigation", { name: "App" })
  await expect(nav.getByText("Alice Tran")).toBeVisible()
  await expect(page.getByText(alice).first()).toBeVisible()
  // Records any frame that shows Alice's jobs under Bao's name, or Bao's jobs under Alice's.
  await page.evaluate(
    ([a, b]) => {
      const w = window as unknown as { mixed: string[] }
      w.mixed = []
      new MutationObserver(() => {
        const text = document.body.textContent ?? ""
        if (text.includes("Bao Le") && text.includes(a)) w.mixed.push("bao-with-alice-jobs")
        if (text.includes("Alice Tran") && text.includes(b)) w.mixed.push("alice-with-bao-jobs")
      }).observe(document, { subtree: true, childList: true, characterData: true })
    },
    [alice, bao] as const,
  )

  // Bao logs in from a second tab. The cookie changes for both tabs and the first is not told.
  const second = await context.newPage()
  await personWithJobs(second.request, headers, "Bao Le", bao, 1)

  await page.bringToFront()
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    window.dispatchEvent(new Event("focus"))
  })
  await expect(nav.getByText("Bao Le")).toBeVisible()
  await expect(page).toHaveURL(/\/apply$/)
  await expect(page.getByText(bao).first()).toBeVisible()
  await expect(page.getByText(alice)).toHaveCount(0)
  await expect(nav.getByText("Alice Tran")).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { mixed: string[] }).mixed)).toEqual([])
})

const ROLES = ["Marketing intern", "Growth analyst intern"] as const

async function seedBoard(page: Page, baseURL: string) {
  const headers = { origin: baseURL }
  const api = page.request
  await logIn(api, `apply-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })
  await api.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv", title: "Junior Marketing CV" } },
  })
  const at = new Date().toISOString()
  const res = await api.post("/api/dev/jobs", {
    headers,
    data: {
      jobs: ROLES.map((role, i) => ({
        number: i + 1,
        stage: "maybe",
        role,
        company: "Lumière",
        createdAt: at,
        stageEnteredAt: at,
        lastActivityAt: at,
      })),
    },
  })
  expect(res.ok()).toBe(true)
  return { headers, jobIds: ((await res.json()) as { jobIds: string[] }).jobIds }
}

async function stageOf(api: APIRequestContext, headers: Record<string, string>, jobId: string) {
  const res = await api.post("/api/reads/board.read", { headers, data: { input: {} } })
  const board = (await res.json()) as { cards: { id: string; stage: string }[] }
  return board.cards.find((c) => c.id === jobId)?.stage
}

/** Tab to a card and move it with `S` and the stage's digit, as W5.8 does. */
async function moveByKeyboard(page: Page, role: string, digit: string) {
  await page.getByRole("article", { name: `${role}, Lumière` }).focus()
  await page.keyboard.press("s")
  await page.getByRole("menu").waitFor()
  await page.keyboard.press(digit)
}

const liveRegion = (page: Page) => page.locator(".sr-only[role=status]")

test("a tab left on Apply after a move reads the next person's board a few times, and Z leaves the last person's move", async ({
  page,
  context,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  const alice = `Alice Co ${randomUUID().slice(0, 8)}`
  const bao = `Bao Co ${randomUUID().slice(0, 8)}`
  await personWithJobs(page.request, headers, "Alice Tran", alice, 7)

  await page.goto("/apply")
  const nav = page.getByRole("navigation", { name: "App" })
  await expect(nav.getByText("Alice Tran")).toBeVisible()
  // Alice moves a job, so the tab holds her board cache and a receipt `Z` would undo.
  await page
    .getByRole("article", { name: new RegExp(`, ${alice}$`) })
    .first()
    .focus()
  await page.keyboard.press("s")
  await page.getByRole("menu").waitFor()
  await page.keyboard.press("4")
  await expect(liveRegion(page)).toHaveText(/moved to Interview\.$/)

  const reads: string[] = []
  const undos: string[] = []
  page.on("request", (req) => {
    if (req.url().endsWith("/api/reads/board.read")) reads.push(req.url())
    if (req.url().endsWith("/api/commands/receipt.undo")) undos.push(req.url())
  })

  // Bao logs in from a second tab. The cookie changes for both tabs and the first is not told.
  const second = await context.newPage()
  await personWithJobs(second.request, headers, "Bao Le", bao, 1)

  await page.bringToFront()
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    window.dispatchEvent(new Event("focus"))
  })
  await expect(nav.getByText("Bao Le")).toBeVisible()
  await expect(page.getByText(bao).first()).toBeVisible()
  await expect(page.getByText(alice)).toHaveCount(0)

  // A snapshot dropped against Alice's floor would queue another read, about 50 a second.
  await page.waitForTimeout(5_000)
  await expect(page.getByText(bao).first()).toBeVisible()
  expect(reads.length).toBeLessThanOrEqual(3)

  await page.locator("body").press("z")
  await page.waitForTimeout(500)
  expect(undos).toEqual([])
})

test("Mark as applied is announced, and its failure names the stage the job went back to", async ({
  page,
  baseURL,
}) => {
  const { headers, jobIds } = await seedBoard(page, baseURL!)
  await page.goto("/apply")

  await moveByKeyboard(page, ROLES[0], "3")
  await page.getByRole("button", { name: "Mark as applied" }).click()
  await expect(liveRegion(page)).toHaveText("Marketing intern moved to Applied.")
  await expect.poll(() => stageOf(page.request, headers, jobIds[0]!)).toBe("applied")

  await page.route("**/api/commands/job.move", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: '{"code":"internal"}' }),
  )
  await moveByKeyboard(page, ROLES[1], "3")
  await page.getByRole("button", { name: "Mark as applied" }).click()
  await expect(liveRegion(page)).toHaveText(
    "Growth analyst intern couldn’t move. It’s back in Maybe?.",
  )
  await expect(page.getByText("Couldn’t move Growth analyst intern.")).toBeVisible()
  expect(await stageOf(page.request, headers, jobIds[1]!)).toBe("maybe")
})

test("Z undoes the last receipt, and refuses once the job changed since", async ({
  page,
  baseURL,
}) => {
  const { headers, jobIds } = await seedBoard(page, baseURL!)
  const jobId = jobIds[0]!
  await page.goto("/apply")

  await moveByKeyboard(page, ROLES[0], "4")
  await expect.poll(() => stageOf(page.request, headers, jobId)).toBe("interview")
  await page.keyboard.press("z")
  await expect(liveRegion(page)).toHaveText("Move undone.")
  await expect.poll(() => stageOf(page.request, headers, jobId)).toBe("maybe")

  // A second `Z` undoes the undo.
  await page.keyboard.press("z")
  await expect(liveRegion(page)).toHaveText("Move redone.")
  await expect.poll(() => stageOf(page.request, headers, jobId)).toBe("interview")

  // Another device moves the job, so undoing the last receipt here is refused.
  await page.request.post("/api/commands/job.move", {
    headers,
    data: { commandId: randomUUID(), input: { jobId, entry: { to: "offer" } } },
  })
  await page.keyboard.press("z")
  await expect(page.getByText("This job changed since. Undo skipped.")).toBeVisible()
  expect(await stageOf(page.request, headers, jobId)).toBe("offer")
})

test("a job that isn’t on the board says so and leads back to Apply", async ({ page, baseURL }) => {
  await seedBoard(page, baseURL!)
  await page.goto("/apply/999")

  await expect(page.getByText("This job isn’t on your board.")).toBeVisible()
  await page.getByRole("link", { name: "Back to Apply" }).click()
  await expect(page).toHaveURL(/\/apply$/)
  await expect(page.getByRole("article", { name: `${ROLES[0]}, Lumière` })).toBeVisible()
})
