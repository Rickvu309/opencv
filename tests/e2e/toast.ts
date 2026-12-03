import { type Page, expect } from "@playwright/test"

/**
 * Checks that a toast's action button reads in full: its label sits on one line inside the
 * button, the button sits inside its toast, and the toast inside the viewport. `relabel` swaps
 * the label first, to check a translated one such as "Bỏ". Retries while the toaster moves
 * after a resize.
 */
export async function expectToastActionReads(page: Page, label: string, relabel?: string) {
  const button = page
    .getByRole("region", { name: /Notifications/ })
    .getByRole("button", { name: label })
  await expect(button).toBeVisible()
  await expect(async () => {
    const box = await button.evaluate((el, relabel) => {
      if (relabel) el.textContent = relabel
      const range = document.createRange()
      range.selectNodeContents(el)
      const text = range.getBoundingClientRect()
      const own = el.getBoundingClientRect()
      const toast = el.closest("[data-sonner-toast]")!.getBoundingClientRect()
      const title = el.closest("[data-sonner-toast]")!.querySelector("[data-title]")
      return {
        lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
        text: { left: text.left, right: text.right, width: text.width },
        own: { left: own.left, right: own.right, width: own.width, height: own.height },
        toast: { left: toast.left, right: toast.right },
        titleRight: title?.getBoundingClientRect().right ?? 0,
        viewport: window.innerWidth,
      }
    }, relabel)
    expect(box.lines, "label on one line").toBe(1)
    expect(box.own.width, "button wider than its label").toBeGreaterThan(box.text.width + 12)
    expect(box.text.left).toBeGreaterThanOrEqual(box.own.left)
    expect(box.text.right).toBeLessThanOrEqual(box.own.right)
    expect(box.own.height).toBeLessThanOrEqual(32.5)
    expect(box.titleRight, "title clear of the button").toBeLessThanOrEqual(box.own.left)
    expect(box.own.left).toBeGreaterThanOrEqual(box.toast.left)
    expect(box.own.right).toBeLessThanOrEqual(box.toast.right)
    expect(box.toast.left).toBeGreaterThanOrEqual(0)
    expect(box.toast.right).toBeLessThanOrEqual(box.viewport)
  }).toPass({ timeout: 3000 })
}
