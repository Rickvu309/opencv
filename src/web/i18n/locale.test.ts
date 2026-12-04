// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { resolveLocale } from "./locale.ts"

Object.defineProperty(navigator, "languages", { value: ["vi-VN", "vi", "en-US"] })
afterEach(() => localStorage.clear())

describe("the app's language", () => {
  it("is English until a person picks another, even in a Vietnamese browser", () => {
    expect(resolveLocale()).toBe("en")
  })

  it("follows the Language setting", () => {
    localStorage.setItem("opencv.language", "vi")
    expect(resolveLocale()).toBe("vi")
    localStorage.setItem("opencv.language", "browser")
    expect(resolveLocale()).toBe("vi")
  })
})
