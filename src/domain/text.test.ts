import { describe, expect, it } from "vitest"
import { foldForSearch, isNfc, toNfc } from "./text.ts"

describe("text", () => {
  it("turns NFD into NFC", () => {
    const nfd = "Kinh nghiệm làm việc".normalize("NFD")
    expect(isNfc(nfd)).toBe(false)
    const nfc = toNfc(nfd)
    expect(isNfc(nfc)).toBe(true)
    expect(nfc).toBe("Kinh nghiệm làm việc".normalize("NFC"))
    expect(nfc.length).toBeLessThan(nfd.length)
  })

  it("folds đ to d and strips marks for search", () => {
    expect(foldForSearch("Đặng Văn Định")).toBe("dang van dinh")
    expect(foldForSearch("đường")).toBe("duong")
    expect(foldForSearch("Kinh nghiệm".normalize("NFD"))).toBe(
      foldForSearch("Kinh nghiệm".normalize("NFC")),
    )
  })

  it("turns U+00A0 into a plain space", () => {
    expect(foldForSearch("Nami Labs")).toBe("nami labs")
  })
})
