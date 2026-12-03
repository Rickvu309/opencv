import { expect, test } from "@playwright/test"
import { caretIn, longCv, openNewCv, storedPaper, storedText, writeDoc } from "./paper-editor.ts"

test("a new CV shows its placeholders until typed into", async ({ page, baseURL }) => {
  await openNewCv(page, baseURL!)
  const name = page.locator(".p-name")
  const role = page.locator(".p-entry-title").first()
  await expect(name).toHaveAttribute("data-placeholder", "Your name")
  await expect(role).toHaveAttribute("data-placeholder", "Role, company")
  await expect(page.locator(".p-entry-title").nth(1)).toHaveAttribute(
    "data-placeholder",
    "School, degree",
  )

  await caretIn(page, ".p-name", 0)
  await page.keyboard.type("Linh Nguyen")
  await expect(name).not.toHaveAttribute("data-placeholder")
  await caretIn(page, ".p-entry-title", 0)
  await page.keyboard.type("Marketing Intern, Lumière")
  await expect(role).not.toHaveAttribute("data-placeholder")
})

test("a CV typed with bold, a list and a heading saves through the step log", async ({
  page,
  baseURL,
}) => {
  const id = await openNewCv(page, baseURL!)
  await caretIn(page, ".p-name", 0)
  await page.keyboard.type("Linh Nguyen")
  await caretIn(page, '.p-section[data-section="skills"] .p-para', 0)
  await page.getByRole("button", { name: "Text style" }).click()
  await page.getByRole("menuitem", { name: "Heading 2" }).click()
  await expect(page.getByRole("menu")).toBeHidden()
  await page.keyboard.type("Tools")
  await page.keyboard.press("Enter")
  await page.keyboard.type("- Figma")
  await page.keyboard.press("Enter")
  await page.keyboard.press("ControlOrMeta+b")
  await page.keyboard.type("Canva")

  await expect
    .poll(() => storedText(page.request, id), { timeout: 8000 })
    .toContain("Skills\nTools\nFigma\nCanva")
  const json = JSON.stringify((await storedPaper(page.request, id)).doc)
  expect(json).toContain('"style":"h2"')
  expect(json).toContain('"type":"bold"')
  expect(json).toContain('"type":"list"')

  await page.reload()
  await expect(page.locator(".p-name")).toHaveText("Linh Nguyen")
  await expect(page.locator(".p-para[data-style='h2']")).toHaveText("Tools")
  await expect(page.locator(".p-list strong")).toHaveText("Canva")
})

test("Template switches between Classic, Modern and Compact as one undo step", async ({
  page,
  baseURL,
}) => {
  await openNewCv(page, baseURL!)
  const sheet = page.locator(".paper-sheet")
  await expect(sheet).toHaveAttribute("data-template", "classic")
  for (const [label, id] of [
    ["Modern", "modern"],
    ["Compact", "compact"],
  ] as const) {
    await page.getByRole("button", { name: "File" }).click()
    await page.getByRole("menuitem", { name: "Template" }).click()
    await page.getByRole("menuitem", { name: label }).click()
    await expect(sheet).toHaveAttribute("data-template", id)
  }
  await caretIn(page, ".p-name", 0)
  await page.keyboard.press("ControlOrMeta+z")
  await expect(sheet).toHaveAttribute("data-template", "modern")
})

test("the fit meter counts the lines past the bottom margin", async ({ page, baseURL }) => {
  const id = await openNewCv(page, baseURL!)
  await writeDoc(page.request, baseURL!, id, (doc) => longCv(doc, 40))
  await page.reload()
  const meter = page.locator(".paper-fit-label")
  await expect(meter).toHaveText(/^\d+ lines? over$/)
  await expect(page.locator(".paper-fit")).toHaveAttribute("data-over", "true")

  await writeDoc(page.request, baseURL!, id, (doc) => longCv(doc, 4))
  await page.reload()
  await expect(meter).toHaveText("Fits")
})

test("two tabs of one Paper converge", async ({ page, baseURL }) => {
  const id = await openNewCv(page, baseURL!)
  const other = await page.context().newPage()
  await other.goto(`/paper/${id}`)
  await other.locator(".paper-editable").waitFor()

  await caretIn(page, ".p-name", 0)
  await page.keyboard.type("Linh")
  await caretIn(other, ".p-contact", 0)
  await other.keyboard.type("linh@example.test")

  for (const tab of [page, other]) {
    await expect(tab.locator(".p-name")).toHaveText("Linh", { timeout: 8000 })
    await expect(tab.locator(".p-contact")).toHaveText("linh@example.test", { timeout: 8000 })
  }
})

test("a batch the server refuses keeps the text and offers Discard", async ({ page, baseURL }) => {
  await openNewCv(page, baseURL!)
  await page.route("**/api/paper/*/steps", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({ status: "refused", version: 0, code: "refused", index: 0 }),
        })
      : route.continue(),
  )
  await caretIn(page, ".p-name", 0)
  await page.keyboard.type("Linh Nguyen")

  const message = page.getByText("Couldn't save your changes. They're kept in this browser.")
  await expect(message).toBeVisible({ timeout: 8000 })
  await expect(page.locator(".p-name")).toHaveText("Linh Nguyen")
  await page.getByRole("button", { name: "Discard" }).click()
  await expect(message).toBeHidden({ timeout: 8000 })
  await expect(page.locator(".p-name")).toHaveText("", { timeout: 8000 })
})

for (const keys of [1100, 5000]) {
  test(`${keys} keys typed offline save when the connection returns`, async ({ page, baseURL }) => {
    test.setTimeout(240_000)
    const id = await openNewCv(page, baseURL!)
    const skills = '.p-section[data-section="skills"] .p-para'
    const refused: number[] = []
    page.on("response", (res) => {
      if (res.url().endsWith("/steps") && res.status() >= 400) refused.push(res.status())
    })
    let typed = ""
    while (typed.length < keys) typed += "Nguyễn Thị Linh thực tập sinh marketing "
    typed = typed.slice(0, keys)

    await caretIn(page, skills, 0)
    await page.context().setOffline(true)
    await page.keyboard.type(typed)
    await expect(page.locator(skills).first()).toHaveText(typed)
    await page.context().setOffline(false)

    const stored = async () => {
      const text = await storedText(page.request, id)
      return text.slice(text.indexOf("Skills\n") + "Skills\n".length)
    }
    await expect.poll(stored, { timeout: 60_000 }).toBe(typed)
    expect(await stored()).toBe(typed.normalize("NFC"))
    expect((await storedPaper(page.request, id)).docVersion).toBeGreaterThanOrEqual(keys)
    expect(refused).toEqual([])
  })
}
