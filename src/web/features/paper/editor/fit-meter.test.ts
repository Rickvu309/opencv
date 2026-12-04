import { describe, expect, test } from "vitest"
import { fitLabel } from "../../../../domain/paper/fit.ts"
import { FitStore, tighterDesigns } from "./fit-meter.tsx"

describe("Fit to one page", () => {
  test("tightens density, then margins, then size", () => {
    const steps = tighterDesigns({
      template: "classic",
      font: "inter",
      size: 11,
      density: "roomy",
      margins: "wide",
    }).map((d) => `${d.density}/${d.margins}/${d.size}`)
    expect(steps).toEqual([
      "normal/wide/11",
      "compact/wide/11",
      "compact/normal/11",
      "compact/narrow/11",
      "compact/narrow/10.5",
      "compact/narrow/10",
    ])
  })

  test("has nothing left to try at the tightest design", () => {
    expect(
      tighterDesigns({
        template: "classic",
        font: "inter",
        size: 10,
        density: "compact",
        margins: "narrow",
      }),
    ).toEqual([])
  })
})

describe("the fit meter", () => {
  const verdict = {
    version: 3,
    fits: false,
    overflowPx: 30,
    pages: 2,
    contentPx: 1009,
    availablePx: 979,
    linePx: 22.5,
  }

  test("shows the server verdict once it arrives, and the hint again after any change", () => {
    const store = new FitStore()
    store.set({ kind: "almost" })
    expect(store.get()?.source).toBe("hint")
    store.setServer(verdict)
    expect(store.get()?.source).toBe("server")
    expect(fitLabel(store.get()!.fit)).toBe("2 lines over")
    store.set({ kind: "fits" })
    expect(store.get()?.source).toBe("server")
    store.stale()
    expect(store.get()?.source).toBe("hint")
    expect(fitLabel(store.get()!.fit)).toBe("Fits")
  })
})
