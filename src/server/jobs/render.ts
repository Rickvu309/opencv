import type { FitVerdict } from "../../domain/paper/fit.ts"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import type { PaperKind } from "../../domain/paper/templates.ts"
import { type Chromium, chromiumPool } from "../paper/pdf.ts"
import { printDocument } from "../paper/print.ts"
import { verdictOf } from "../paper/verdict.ts"

/** A Paper as stored: the kept view is what prints, so pending Coach insertions never reach a file. */
export type PrintablePaper = {
  readonly kind: PaperKind
  readonly title: string
  readonly doc: PaperDocJson
  readonly docVersion: number
}

export type RenderJobs = {
  /**
   * The fit verdict for the Paper's latest stored version. At most one verdict per Paper runs
   * and one waits: a burst of saves shares the waiting run, which loads the newest version.
   */
  verdict(paperId: string, load: () => Promise<PrintablePaper | null>): Promise<FitVerdict | null>
  pdf(paper: PrintablePaper): Promise<Uint8Array>
  close(): Promise<void>
}

type Lane = { tail: Promise<unknown>; waiting: Promise<FitVerdict | null> | null }

export function renderJobs(chromium: Chromium = chromiumPool({ size: 2 })): RenderJobs {
  const lanes = new Map<string, Lane>()

  const measure = async (load: () => Promise<PrintablePaper | null>) => {
    const paper = await load()
    if (!paper) return null
    const layout = await chromium.measure(printDocument(paper.kind, paper.doc, paper.title))
    return verdictOf(layout, paper.docVersion)
  }

  return {
    verdict(paperId, load) {
      const lane = lanes.get(paperId) ?? { tail: Promise.resolve(), waiting: null }
      if (lane.waiting) return lane.waiting
      const run = lane.tail.then(() => {
        lane.waiting = null
        return measure(load)
      })
      const tail = run.catch(() => undefined)
      lane.waiting = run
      lane.tail = tail
      lanes.set(paperId, lane)
      void tail.then(() => {
        if (lane.tail === tail) lanes.delete(paperId)
      })
      return run
    },
    async pdf(paper) {
      const { bytes } = await chromium.pdf(printDocument(paper.kind, paper.doc, paper.title))
      return bytes
    },
    close: () => chromium.close(),
  }
}
