import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { type Page, expect, test } from "@playwright/test"
import type { Instant } from "../../src/domain/time.ts"
import { type ApplyFixture, resolveJobs } from "../fixtures/apply.ts"
import { logIn } from "./login.ts"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

const W5_3 = JSON.parse(
  readFileSync(new URL("../fixtures/apply-w5-3.json", import.meta.url), "utf8"),
) as ApplyFixture

/** A set-up person with the fixture's Maybe? and Applied jobs. */
async function personWithJobs(page: Page, baseURL: string) {
  const headers = { origin: baseURL }
  await logIn(page.request, `phone-apply-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await page.request.post("/api/me/setup", { headers, data: {} })
  const jobs = resolveJobs(W5_3, new Date().toISOString() as Instant).filter(
    (job) => job.stage === "maybe" || job.stage === "applied",
  )
  for (const { cv: _, ...job } of jobs) {
    const res = await page.request.post("/api/dev/jobs", {
      headers,
      data: { jobs: [{ ...job, cvPaperId: null }] },
    })
    expect(res.status()).toBe(200)
  }
  return jobs
}

test("a phone shows one stage at a time, moves a job through the sheet, and comes back from a job", async ({
  page,
  baseURL,
}) => {
  const jobs = await personWithJobs(page, baseURL!)
  const applied = jobs.filter((job) => job.stage === "applied")
  const moving = applied[0]!

  await page.goto("/apply")
  const strip = page.getByRole("tablist", { name: "Stages" })
  await expect(strip.getByRole("tab", { selected: true })).toHaveAccessibleName(/^Maybe\?, /)
  // Desktop's folded columns never show on a phone.
  await expect(page.getByRole("button", { name: /^Not now, \d+ jobs?$/ })).toHaveCount(0)

  // A chip switches the stage and names it in the URL.
  await strip.getByRole("tab", { name: `Applied, ${applied.length} jobs` }).tap()
  await expect(page).toHaveURL(/[?&]stage=applied/)
  const appliedPage = page.getByRole("tabpanel", { name: /^Applied/ })
  await expect(appliedPage.getByText(moving.role, { exact: true })).toBeVisible()

  // Swiping to the next page picks its stage.
  await page.locator("#stage-panel-applied").evaluate((panel) => {
    const pager = panel.parentElement!
    pager.scrollTo({ left: pager.clientWidth * 3, behavior: "instant" })
  })
  await expect(page).toHaveURL(/[?&]stage=interview/)
  await expect(strip.getByRole("tab", { selected: true })).toHaveAccessibleName(/^Interview, /)
  await strip.getByRole("tab", { name: /^Applied, / }).tap()
  await expect(page).toHaveURL(/[?&]stage=applied/)

  // The card's Move to opens the sheet, with a check on the stage the job is in.
  await appliedPage.getByRole("button", { name: `Actions for ${moving.role}`, exact: true }).tap()
  await page.getByRole("menuitem", { name: "Move to" }).tap()
  const sheet = page.getByRole("dialog", { name: "Move to" })
  await expect(sheet.getByRole("button", { name: /^Applied, / })).toHaveAttribute(
    "aria-current",
    "true",
  )
  await sheet.getByRole("button", { name: "Interview, 0 jobs" }).tap()
  await expect(sheet).toBeHidden()
  await expect(page.getByText("Moved to Interview", { exact: true })).toBeVisible()
  await expect(appliedPage.getByText(moving.role, { exact: true })).toHaveCount(0)
  await expect(strip.getByRole("tab", { name: "Interview, 1 job" })).toBeVisible()

  await strip.getByRole("tab", { name: "Interview, 1 job" }).tap()
  const interviewPage = page.getByRole("tabpanel", { name: /^Interview/ })
  await expect(interviewPage.getByText(moving.role, { exact: true })).toBeVisible()

  // The job opens full width, and the chevron goes back to the same stage.
  await interviewPage.getByText(moving.role, { exact: true }).tap()
  await expect(page).toHaveURL(/\/apply\/\d+\?.*stage=interview/)
  await expect(page.getByRole("heading", { level: 1, name: moving.role })).toBeVisible()
  await expect(page.getByRole("button", { name: "Stage: Interview" })).toBeVisible()
  await page.getByRole("link", { name: "Back to Apply" }).tap()
  await expect(page).toHaveURL(/\/apply\?.*stage=interview/)
  await expect(strip.getByRole("tab", { selected: true })).toHaveAccessibleName(/^Interview, /)
  await expect(interviewPage.getByText(moving.role, { exact: true })).toBeVisible()
})
