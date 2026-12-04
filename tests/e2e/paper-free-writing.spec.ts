import { type Page, expect, test } from "@playwright/test"
import { caretIn, openNewCv, storedText } from "./paper-editor.ts"

/**
 * The owner's complaint, "i can not write freely", as the cases that failed on the old CV form.
 * A CV is free styled lines now, so each case writes the way a person would in Word or Docs.
 */
const NAME = ".p-para[data-style=title]"
const CONTACT = ".p-para[data-style=subtitle]"
const ROLE = ".p-para[data-style=h3]"

/** Every line of the sheet in order, as `style:text`, with list items as `li:text`. */
const lines = (page: Page) =>
  page
    .locator(".paper-editable")
    .evaluate((root) =>
      [...root.children].flatMap((el) =>
        el.classList.contains("p-list")
          ? [...el.querySelectorAll(".p-item .p-para")].map((p) => `li:${p.textContent}`)
          : [`${(el as HTMLElement).dataset.style}:${el.textContent}`],
      ),
    )

test.beforeEach(async ({ page, baseURL }) => {
  await openNewCv(page, baseURL!)
})

test("Enter after the name starts a body line under it", async ({ page }) => {
  await caretIn(page, NAME, 0)
  await page.keyboard.type("Linh Nguyen")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Product designer")
  expect((await lines(page)).slice(0, 3)).toEqual([
    "title:Linh Nguyen",
    "normal:Product designer",
    "subtitle:",
  ])
})

test("Shift+Enter in the contact line starts a second contact line", async ({ page }) => {
  await caretIn(page, CONTACT, 0)
  await page.keyboard.type("linh@example.com")
  await page.keyboard.press("Shift+Enter")
  await page.keyboard.type("Hanoi, Vietnam")
  expect((await lines(page)).slice(1, 3)).toEqual([
    "subtitle:linh@example.com",
    "subtitle:Hanoi, Vietnam",
  ])
})

test("Enter at the start of the name opens a line above it", async ({ page }) => {
  await caretIn(page, NAME, 0)
  await page.keyboard.type("Linh Nguyen")
  await caretIn(page, NAME, 0)
  await page.keyboard.press("Enter")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.type("CURRICULUM VITAE")
  const [first, second] = await lines(page)
  expect(first).toMatch(/:CURRICULUM VITAE$/)
  expect(second).toBe("title:Linh Nguyen")
})

test("a summary fits between the contact line and the first section", async ({ page }) => {
  await caretIn(page, CONTACT, "end")
  await page.keyboard.press("Enter")
  await page.keyboard.type("A short summary about me.")
  expect((await lines(page)).slice(1, 4)).toEqual([
    "subtitle:",
    "normal:A short summary about me.",
    "h1:Experience",
  ])
})

test("a description goes straight under a role line, and Backspace takes the line away", async ({
  page,
}) => {
  await caretIn(page, ROLE, 0)
  await page.keyboard.type("Marketing Intern")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Did great things")
  expect((await lines(page)).slice(3, 5)).toEqual([
    "h3:Marketing Intern",
    "normal:Did great things",
  ])
  const before = (await lines(page)).length
  for (let i = 0; i < "Did great things".length + 1; i++) await page.keyboard.press("Backspace")
  expect(await lines(page)).toHaveLength(before - 1)
  expect((await lines(page))[3]).toBe("h3:Marketing Intern")
})

test("Backspace at the start of a section title joins it to the line above", async ({ page }) => {
  await caretIn(page, ".p-list .p-para", 0)
  await page.keyboard.type("Ran 12 campaigns. ")
  const before = await lines(page)
  await page.locator(".p-para[data-style=h1]", { hasText: "Education" }).click()
  await page.keyboard.press("Home")
  await page.keyboard.press("Backspace")
  const at = before.indexOf("h1:Education")
  expect(await lines(page)).toEqual([
    ...before.slice(0, at - 1),
    "li:Ran 12 campaigns. Education",
    ...before.slice(at + 1),
  ])
})

test("a selection across two sections deletes all of it", async ({ page }) => {
  await caretIn(page, ".p-para[data-style=h1]", 2)
  await page.keyboard.down("Shift")
  for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowDown")
  await page.keyboard.press("End")
  await page.keyboard.up("Shift")
  await page.keyboard.press("Backspace")
  expect(await lines(page)).toEqual(["title:", "subtitle:", "h1:Ex"])
})

test("a plain-text CV pasted into the name keeps every line", async ({ page }) => {
  await caretIn(page, NAME, 0)
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData(
      "text/plain",
      "Linh Nguyen\nlinh@example.com\n\nEXPERIENCE\nMarketing Intern, Lumière\n2024 - 2025\n- Grew followers 40%\n\nSKILLS\nFigma, Canva",
    )
    document
      .querySelector(".paper-editable")!
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }))
  })
  const texts = (await lines(page)).map((l) => l.slice(l.indexOf(":") + 1))
  for (const line of [
    "Linh Nguyen",
    "linh@example.com",
    "EXPERIENCE",
    "Marketing Intern, Lumière",
    "2024 - 2025",
    "SKILLS",
    "Figma, Canva",
  ])
    expect(texts).toContain(line)
})

test("after select all and delete, a whole CV can be written again", async ({ page }) => {
  const id = page.url().split("/").at(-1)!
  await caretIn(page, NAME, 0)
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  for (const [i, line] of ["Linh", "linh@x.com", "I build things.", "Second para."].entries()) {
    if (i > 0) await page.keyboard.press("Enter")
    await page.keyboard.type(line)
  }
  const texts = (await lines(page)).map((l) => l.slice(l.indexOf(":") + 1))
  expect(texts).toEqual(["Linh", "linh@x.com", "I build things.", "Second para."])
  await expect
    .poll(() => storedText(page.request, id), { timeout: 8000 })
    .toBe("Linh\nlinh@x.com\nI build things.\nSecond para.")
})

test("typing a line and styling it Heading 1 starts a new section", async ({ page }) => {
  await caretIn(page, ".paper-editable > .p-para[data-style=normal]", 0)
  await page.keyboard.type("Figma")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Languages")
  await page.keyboard.press("ControlOrMeta+Alt+1")
  expect((await lines(page)).slice(-2)).toEqual(["normal:Figma", "h1:Languages"])
})
