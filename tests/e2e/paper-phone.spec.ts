import { expect, test } from "@playwright/test"
import { openNewCv, storedText } from "./paper-editor.ts"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test("a phone writes in Write view, checks the fit in Page view and reaches the menus in More", async ({
  page,
  baseURL,
}) => {
  const id = await openNewCv(page, baseURL!)
  const view = page.getByRole("group", { name: "View" })
  const write = view.getByRole("button", { name: "Write" })
  const pageView = view.getByRole("button", { name: "Page" })
  const sheet = page.locator(".paper-sheet")

  // A phone opens in Write: the same editor, reflowed off the A4 page, with the phone toolbar.
  await expect(write).toHaveAttribute("aria-pressed", "true")
  await expect(sheet).toHaveClass(/paper-write/)
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Ask Coach" })).toBeVisible()

  await page.locator(".paper-editable .p-para[data-style=title]").tap()
  await page.keyboard.type("Linh Nguyen")
  await expect(page.locator(".paper-editable .p-para[data-style=title]")).toHaveText("Linh Nguyen")
  await expect.poll(() => storedText(page.request, id)).toContain("Linh Nguyen")

  // Page shows the A4 sheet fitted to the width, with the fit check above it.
  await pageView.tap()
  await expect(pageView).toHaveAttribute("aria-pressed", "true")
  await expect(sheet).not.toHaveClass(/paper-write/)
  await expect(page.getByRole("status").filter({ hasText: "Fits on one page" })).toBeVisible()
  const box = await sheet.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(16)
  expect(box!.x + box!.width).toBeLessThanOrEqual(390 - 16)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)

  // The choice is remembered for the next Paper.
  await page.reload()
  await expect(view.getByRole("button", { name: "Page" })).toHaveAttribute("aria-pressed", "true")

  // More holds the desktop menus; picking Modern changes the template.
  await page.getByRole("button", { name: "More" }).tap()
  const more = page.getByRole("dialog")
  await expect(more.getByRole("group", { name: "File" })).toBeVisible()
  await expect(more.getByRole("group", { name: "Edit" })).toBeVisible()
  await more.getByRole("button", { name: "Modern" }).tap()
  await expect(more).toBeHidden()
  await expect(sheet).toHaveAttribute("data-template", "modern")
})
