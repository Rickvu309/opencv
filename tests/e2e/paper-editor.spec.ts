import { expect, test } from "@playwright/test"
import { Node } from "prosemirror-model"
import { type ListShape, listMarkers } from "../../src/domain/paper/lists.ts"
import { paperSchema } from "../../src/domain/paper/schema.ts"
import { caretIn, longCv, openNewCv, storedPaper, storedText, writeDoc } from "./paper-editor.ts"
import { expectToastActionReads } from "./toast.ts"

test("a new CV shows its placeholders until typed into", async ({ page, baseURL }) => {
  await openNewCv(page, baseURL!)
  const name = page.locator(".p-para[data-style=title]")
  const role = page.locator(".p-para[data-style=h3]").first()
  await expect(name).toHaveAttribute("data-placeholder", "Your name")
  await expect(role).toHaveAttribute("data-placeholder", "Role, company  ·  Dates")
  await expect(page.locator(".p-para[data-style=h3]").nth(1)).toHaveAttribute(
    "data-placeholder",
    "School, degree  ·  Years",
  )

  await caretIn(page, ".p-para[data-style=title]", 0)
  await page.keyboard.type("Linh Nguyen")
  await expect(name).not.toHaveAttribute("data-placeholder")
  await caretIn(page, ".p-para[data-style=h3]", 0)
  await page.keyboard.type("Marketing Intern, Lumière")
  await expect(role).not.toHaveAttribute("data-placeholder")
})

test("a CV typed with bold, a list and a heading saves through the step log", async ({
  page,
  baseURL,
}) => {
  const id = await openNewCv(page, baseURL!)
  await caretIn(page, ".p-para[data-style=title]", 0)
  await page.keyboard.type("Linh Nguyen")
  await caretIn(page, ".paper-editable > .p-para[data-style=normal]", 0)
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
  await expect(page.locator(".p-para[data-style=title]")).toHaveText("Linh Nguyen")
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
  await caretIn(page, ".p-para[data-style=title]", 0)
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

  await caretIn(page, ".p-para[data-style=title]", 0)
  await page.keyboard.type("Linh")
  await caretIn(other, ".p-para[data-style=subtitle]", 0)
  await other.keyboard.type("linh@example.test")

  for (const tab of [page, other]) {
    await expect(tab.locator(".p-para[data-style=title]")).toHaveText("Linh", { timeout: 8000 })
    await expect(tab.locator(".p-para[data-style=subtitle]")).toHaveText("linh@example.test", {
      timeout: 8000,
    })
  }
})

test("every list item shows the marker the page and PDF use", async ({ page, baseURL }) => {
  const id = await openNewCv(page, baseURL!)
  const lists: ListShape[] = [
    { style: "bullet", numbering: null, items: [0, 1, 2, 3, 4, 1, 0].map(item(null)) },
    { style: "check", numbering: null, items: [true, false, null].map((c) => item(c)(0)) },
    { style: "numbered", numbering: "1.1.", items: [0, 1, 1, 2, 0].map(item(null)) },
  ]
  let n = 0
  await writeDoc(page.request, baseURL!, id, (doc) =>
    Node.fromJSON(paperSchema, {
      type: "doc",
      attrs: doc.attrs,
      content: [
        doc.child(0).toJSON(),
        doc.child(1).toJSON(),
        {
          type: "paragraph",
          attrs: { id: `s${n++}`, style: "h1" },
          content: [{ type: "text", text: "Skills" }],
        },
        ...lists.map((list) => ({
          type: "list",
          attrs: { id: `s${n++}`, style: list.style, numbering: list.numbering },
          content: list.items.map((i) => ({
            type: "listItem",
            attrs: { id: `s${n++}`, indent: i.indent, checked: i.checked },
            content: [
              {
                type: "paragraph",
                attrs: { id: `s${n++}` },
                content: [{ type: "text", text: "Figma" }],
              },
            ],
          })),
        })),
      ],
    }),
  )
  await page.reload()
  await page.locator(".p-item").first().waitFor()
  const shown = await page
    .locator(".p-list")
    .evaluateAll((els) =>
      els.map((list) =>
        [...list.children].map(
          (el) => JSON.parse(getComputedStyle(el, "::before").content) as string,
        ),
      ),
    )
  expect(shown).toEqual(lists.map(listMarkers))
})

test("typing in a bullet below the fold scrolls the sheet to the caret", async ({
  page,
  baseURL,
}) => {
  const id = await openNewCv(page, baseURL!)
  await writeDoc(page.request, baseURL!, id, (doc) => longCv(doc, 90))
  await page.reload()
  const last = page.locator(".p-item").last()
  await last.waitFor()
  await caretIn(page, ".p-item:last-child .p-para", "end")
  const scroller = page.locator("[data-paper-scroller]")
  await scroller.evaluate((el) => el.scrollTo(0, 0))
  await expect(last).not.toBeInViewport()
  await page.keyboard.type(" Canva")
  await expect(last).toBeInViewport()
  await expect(last).toContainText("Canva")
})

const REFUSALS = {
  413: { code: "too_large" },
  422: { status: "refused", version: 0, code: "refused", index: 0 },
}

for (const [status, body] of Object.entries(REFUSALS)) {
  test(`after a ${status}, text typed later stays in this browser across a reload until Discard`, async ({
    page,
    baseURL,
  }) => {
    const id = await openNewCv(page, baseURL!)
    let posts = 0
    await page.route("**/api/paper/*/steps", (route) => {
      if (route.request().method() !== "POST") return route.continue()
      posts++
      return route.fulfill({
        status: Number(status),
        contentType: "application/json",
        body: JSON.stringify(body),
      })
    })
    const name = page.locator(".p-para[data-style=title]")
    const message = page.getByText("Couldn't save your changes. They're kept in this browser.")

    await caretIn(page, ".p-para[data-style=title]", 0)
    await page.keyboard.type("Linh")
    await expect(message).toBeVisible({ timeout: 8000 })
    await page.keyboard.type(" Nguyễn Thị")
    await expect(name).toHaveText("Linh Nguyễn Thị")
    await page.waitForTimeout(500)

    await page.reload()
    await expect(message).toBeVisible({ timeout: 8000 })
    await expect(name).toHaveText("Linh Nguyễn Thị")
    const text = await name.textContent()
    expect(text).toBe(text!.normalize("NFC"))
    // Local-only until Discard: the reloaded tab sends nothing.
    const sent = posts
    await page.waitForTimeout(1500)
    expect(posts).toBe(sent)

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await expectToastActionReads(page, "Discard")
    }
    await expectToastActionReads(page, "Discard", "Bỏ")
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.reload()
    await expect(message).toBeVisible({ timeout: 8000 })

    await page.getByRole("button", { name: "Discard" }).click()
    await expect(message).toBeHidden({ timeout: 8000 })
    await expect(name).toHaveText("", { timeout: 8000 })
    expect(await storedText(page.request, id)).not.toContain("Nguyễn Thị")
  })
}

for (const keys of [1100, 5000]) {
  test(`${keys} keys typed offline save when the connection returns`, async ({ page, baseURL }) => {
    test.setTimeout(240_000)
    const id = await openNewCv(page, baseURL!)
    const skills = ".paper-editable > .p-para[data-style=normal]"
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

function item(checked: boolean | null) {
  return (indent: number): ListShape["items"][number] => ({ indent, checked })
}
