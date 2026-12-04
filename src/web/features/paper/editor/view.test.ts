import { describe, expect, test } from "vitest"
import { fitZoom, keyboardInset, parsePaperView } from "./view.ts"

describe("the phone's Paper view", () => {
  test("opens in Write unless Page was picked", () => {
    expect(parsePaperView(null)).toBe("write")
    expect(parsePaperView("write")).toBe("write")
    expect(parsePaperView("page")).toBe("page")
    expect(parsePaperView("Page")).toBe("write")
    expect(parsePaperView("")).toBe("write")
  })
})

describe("the Page view's fit zoom", () => {
  test("fills the width between 16 px gutters with whole percents", () => {
    // (390 - 32) / 794 = 45.09%
    expect(fitZoom(390)).toBe(45)
    expect(fitZoom(360)).toBe(41)
    expect(fitZoom(430)).toBe(50)
    expect(fitZoom(639)).toBe(76)
  })

  test("never makes the sheet wider than the screen", () => {
    for (let width = 280; width < 640; width++) {
      expect((794 * fitZoom(width)) / 100 + 32).toBeLessThanOrEqual(width)
    }
  })

  test("takes a different gutter", () => {
    expect(fitZoom(390, 0)).toBe(49)
  })
})

describe("the keyboard's cover", () => {
  test("is what the visual viewport lost at the bottom", () => {
    expect(keyboardInset(844, { height: 844, offsetTop: 0, scale: 1 })).toBe(0)
    // iPhone: the keyboard shrinks the visual viewport and may scroll it.
    expect(keyboardInset(844, { height: 508, offsetTop: 0, scale: 1 })).toBe(336)
    expect(keyboardInset(844, { height: 508, offsetTop: 40, scale: 1 })).toBe(296)
  })

  test("is nothing while the page is pinch-zoomed", () => {
    expect(keyboardInset(844, { height: 422, offsetTop: 200, scale: 2 })).toBe(0)
  })
})
