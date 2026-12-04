import { i18n, type Messages } from "@lingui/core"
import { afterEach, describe, expect, it } from "vitest"
import { fitVerdict } from "../../domain/paper/fit.ts"
import { fitLabel } from "./paper.ts"

afterEach(() => i18n.activate("en"))

async function inLocale(locale: "en" | "vi") {
  const { messages } = (await import(`./locales/${locale}/messages.po`)) as { messages: Messages }
  i18n.loadAndActivate({ locale, messages })
}

describe("the fit verdict", () => {
  it("is data, not words", () => {
    expect(fitVerdict(900, 979, 22.5)).toEqual({ kind: "fits" })
    expect(fitVerdict(970, 979, 22.5)).toEqual({ kind: "almost_full" })
    expect(fitVerdict(1009, 979, 22.5)).toEqual({ kind: "over", lines: 2 })
    expect(fitVerdict(1000, 979, 22.5)).toEqual({ kind: "over", lines: 1 })
  })
})

describe("the fit meter's label", () => {
  it("reads the English catalog", async () => {
    await inLocale("en")
    expect(fitLabel({ kind: "fits" })).toBe("Fits")
    expect(fitLabel({ kind: "almost_full" })).toBe("Almost full")
    expect(fitLabel({ kind: "over", lines: 1 })).toBe("1 line over")
    expect(fitLabel({ kind: "over", lines: 45 })).toBe("45 lines over")
  })

  it("reads the Vietnamese catalog", async () => {
    await inLocale("vi")
    expect(fitLabel({ kind: "fits" })).toBe("Vừa trang")
    expect(fitLabel({ kind: "almost_full" })).toBe("Gần đầy trang")
    expect(fitLabel({ kind: "over", lines: 1 })).toBe("Quá 1 dòng")
    expect(fitLabel({ kind: "over", lines: 45 })).toBe("Quá 45 dòng")
  })
})
