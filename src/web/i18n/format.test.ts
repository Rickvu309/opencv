import { i18n } from "@lingui/core"
import { afterEach, describe, expect, it } from "vitest"
import { money, shortDate, weekdayName } from "./format.ts"
import { browserLocale } from "./locale.ts"

afterEach(() => i18n.activate("en"))
const inVietnamese = () => i18n.loadAndActivate({ locale: "vi", messages: {} })

describe("dates and money", () => {
  it("read 29/11/26 and 15.000.000 ₫ in Vietnamese", () => {
    inVietnamese()
    expect(shortDate({ year: 2026, month: 11, day: 29 })).toBe("29/11/26")
    expect(money(15_000_000).replace(/\s/g, " ")).toBe("15.000.000 ₫")
    expect(weekdayName(1, "long")).toBe("Thứ Hai")
  })

  it("keep the English board's Dec 6 and Monday", () => {
    expect(shortDate({ year: 2026, month: 12, day: 6 })).toBe("Dec 6")
    expect(shortDate({ year: 2025, month: 12, day: 6 }, true)).toBe("Dec 6, 2025")
    expect(weekdayName(1, "long")).toBe("Monday")
  })
})

describe("browser language", () => {
  it("takes the first language opencv speaks, else English", () => {
    expect(browserLocale(["vi-VN", "en-US"])).toBe("vi")
    expect(browserLocale(["fr-FR", "en-GB"])).toBe("en")
    expect(browserLocale(["ja-JP"])).toBe("en")
  })
})
