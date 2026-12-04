import { expect, test } from "vitest"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import type { Chromium, SheetLayout } from "../paper/pdf.ts"
import { type PrintablePaper, renderJobs } from "./render.ts"

const layout: SheetLayout = {
  contentPx: 900,
  availablePx: 979,
  linePx: 22.5,
  widthPx: 794,
  heightPx: 1123,
  padTopPx: 72,
  padBottomPx: 72,
  padXPx: 88,
}

function fakeChromium() {
  const pending: (() => void)[] = []
  let measured = 0
  const chromium: Chromium = {
    waiting: 0,
    measure: () =>
      new Promise((resolve) => {
        measured++
        pending.push(() => resolve(layout))
      }),
    pdf: () => Promise.resolve({ bytes: new Uint8Array(), layout }),
    close: () => Promise.resolve(),
  }
  return { chromium, pending, measured: () => measured }
}

const doc: PaperDocJson = { type: "doc", content: [{ type: "paragraph" }] }
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

test("a burst of saves on one Paper runs one verdict and one follow-up for the newest version", async () => {
  const { chromium, pending, measured } = fakeChromium()
  const jobs = renderJobs(chromium)
  let version = 1
  const load = async (): Promise<PrintablePaper> => ({
    kind: "cv",
    title: "CV",
    doc,
    docVersion: version,
  })

  const first = jobs.verdict("p1", load)
  await flush()
  version = 2
  const burst = [jobs.verdict("p1", load), jobs.verdict("p1", load), jobs.verdict("p1", load)]
  version = 5
  pending.shift()?.()
  await flush()
  pending.shift()?.()

  expect((await first)?.version).toBe(1)
  expect((await Promise.all(burst)).map((v) => v?.version)).toEqual([5, 5, 5])
  expect(measured()).toBe(2)
})

test("verdicts for different Papers run side by side", async () => {
  const { chromium, pending, measured } = fakeChromium()
  const jobs = renderJobs(chromium)
  const load = async (): Promise<PrintablePaper> => ({
    kind: "cv",
    title: "CV",
    doc,
    docVersion: 1,
  })
  const both = Promise.all([jobs.verdict("a", load), jobs.verdict("b", load)])
  await flush()
  expect(measured()).toBe(2)
  for (const resolve of pending.splice(0)) resolve()
  expect((await both).map((v) => v?.fits)).toEqual([true, true])
})
