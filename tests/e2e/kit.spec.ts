import { expect, test } from "@playwright/test"
import { expectToastActionReads } from "./toast.ts"

test("/dev/kit renders under the production CSP without console errors", async ({ page }) => {
  const errors: string[] = []
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text())
  })
  page.on("pageerror", (err) => errors.push(err.message))

  await page.goto("/dev/kit")
  await expect(page.getByRole("heading", { name: "Kit" })).toBeVisible()

  await page.getByRole("button", { name: "Show toast" }).click()
  await expect(page.getByText("Moved to Closed")).toBeVisible()
  const toasts = page.getByRole("region", { name: /Notifications/ })
  await expect(toasts.getByRole("button", { name: "Undo" })).toBeVisible()
  expect(errors).toEqual([])
})

test("a toast's action reads in full at desktop and phone widths", async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/dev/kit")
    await page.getByRole("button", { name: "Show toast" }).click()
    await expectToastActionReads(page, "Undo")
  }
})
