import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { openNewCv, storedText } from "./paper-editor.ts"

/** Every line of the fixtures' text, as `tests/fixtures/import/old-cv.*` hold it. */
const SOURCE = [
  "Linh Nguyen",
  "linh@example.test | 0901 234 567 | Hà Nội",
  "Curriculum vitae",
  "Experience",
  "Marketing intern, Kite Studio 06/2025 – 08/2025",
  "Wrote 12 posts for the studio's social channels",
  "Planned three launch events with the design team",
  "Event volunteer, Orchard Pay 2024",
  "Welcomed 300 guests at the product launch",
  "Kept the sign-up sheet for 40 volunteers",
  "Tutor, Lotus Bank community club 2023",
  "Taught English to 15 children every Saturday",
  "Page 1 of 2",
  "Education",
  "Foreign Trade University, BA Marketing 2022 – 2026",
  "Thesis on social media for small studios in Hà Nội",
  "Skills",
  "Canva, Excel, English (IELTS 7.0), Vietnamese",
  "Page 2 of 2",
]
const squash = (text: string) => text.normalize("NFC").replace(/\s+/gu, "")

const fixture = (name: string) =>
  fileURLToPath(new URL(`../fixtures/import/${name}`, import.meta.url))

const LANES = [
  { file: "old-cv.pdf", unplaced: ["Curriculum vitae", "Page 1 of 2", "Page 2 of 2"] },
  { file: "old-cv.docx", unplaced: ["Curriculum vitae"] },
]

for (const lane of LANES) {
  test(`lane 9: ${lane.file} becomes a Paper, the review lists unplaced lines and nothing is invented`, async ({
    page,
    baseURL,
  }) => {
    const blank = await openNewCv(page, baseURL!)
    await page.locator("button[aria-pressed][aria-label=Coach]").click()
    await expect(page.getByRole("heading", { name: "Start your CV with Coach" })).toBeVisible()
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name: "Turn my old CV into a Paper" }).click(),
    ])
    await chooser.setFiles(fixture(lane.file))

    const review = page.getByRole("dialog", { name: "Check your new Paper" })
    await expect(review).toBeVisible()
    await expect(
      review.getByRole("heading", { name: `${lane.unplaced.length} line` }),
    ).toBeVisible()
    const lines = review.getByRole("list", { name: "Unplaced lines" }).getByRole("listitem")
    await expect(lines).toHaveCount(lane.unplaced.length)
    for (const [i, text] of lane.unplaced.entries()) await expect(lines.nth(i)).toContainText(text)
    await expect(review.locator(".paper-sheet")).toContainText("Marketing intern, Kite Studio")
    await page.screenshot({ path: test.info().outputPath("oc14-import.png") })

    await review.getByRole("button", { name: "Keep" }).click()
    await expect(review).toBeHidden()
    await expect(page).not.toHaveURL(new RegExp(blank))
    const imported = page.url().split("/cvs/")[1]!.split("/")[0]!
    const text = await storedText(page.request, imported)
    const source = squash(SOURCE.join(""))
    for (const block of text.split("\n").filter(Boolean)) {
      expect(source, `"${block}" is in the file`).toContain(squash(block))
    }
    expect(text).toContain("Wrote 12 posts for the studio's social channels")
    expect(text).toContain("Canva, Excel, English (IELTS 7.0), Vietnamese")
    for (const left of lane.unplaced) expect(text).not.toContain(left)
  })
}

test("lane 9: Discard removes the imported Paper", async ({ page, baseURL }) => {
  await openNewCv(page, baseURL!)
  await page.locator("button[aria-pressed][aria-label=Coach]").click()
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Turn my old CV into a Paper" }).click(),
  ])
  await chooser.setFiles(fixture("old-cv.docx"))
  const review = page.getByRole("dialog", { name: "Check your new Paper" })
  await review.getByRole("button", { name: "Discard" }).click()
  await expect(page.getByText("Paper discarded")).toBeVisible()
  const papers = (await (await page.request.get("/api/papers")).json()) as {
    papers: { title: string }[]
  }
  expect(papers.papers.map((p) => p.title)).not.toContain("old-cv")
})
