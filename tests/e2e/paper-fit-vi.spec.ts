import { readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"
import { longCv, openNewCv, writeDoc } from "./paper-editor.ts"

test.use({ locale: "vi-VN" })
// English is the default, so this person picked Vietnamese in Settings.
test.beforeEach(({ page }) =>
  page.addInitScript(() => localStorage.setItem("opencv.language", "vi")),
)

/** One msgstr from the Vietnamese catalog, so the test follows the catalog, not a copy of it. */
function vi(msgid: string): string {
  const po = readFileSync(
    new URL("../../src/web/i18n/locales/vi/messages.po", import.meta.url),
    "utf8",
  )
  const found = new RegExp(
    `msgid ${JSON.stringify(msgid).replace(/[{}?]/g, "\\$&")}\\nmsgstr "(.+)"`,
  ).exec(po)
  if (!found?.[1]) throw new Error(`no Vietnamese for ${msgid}`)
  return found[1]
}

test("the fit meter speaks Vietnamese in the Vietnamese editor", async ({ page, baseURL }) => {
  const over = vi("{0, plural, one {# line over} other {# lines over}}")
  const otherBranch = /other \{(.+)\}\}$/.exec(over)?.[1] ?? ""
  const linesOver = new RegExp(`^${otherBranch.replace("#", "\\d+")}$`)

  const id = await openNewCv(page, baseURL!)
  await expect(page.locator("html")).toHaveAttribute("lang", "vi")
  await writeDoc(page.request, baseURL!, id, (doc) => longCv(doc, 40))
  await page.reload()
  const meter = page.locator(".paper-fit-label")
  await expect(meter).toHaveText(linesOver)

  await writeDoc(page.request, baseURL!, id, (doc) => longCv(doc, 4))
  await page.reload()
  await expect(meter).toHaveText(vi("Fits"))
})
