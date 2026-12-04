import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { type APIRequestContext, expect, test } from "@playwright/test"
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
