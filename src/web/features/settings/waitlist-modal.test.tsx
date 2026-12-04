import { describe, expect, it } from "vitest"
import { middleEllipsis } from "./waitlist-modal.tsx"

const upTo = (n: number) => (s: string) => s.length <= n

describe("middleEllipsis", () => {
  it("leaves an email that fits alone", () => {
    expect(middleEllipsis("linh.nguyen@gmail.com", upTo(40))).toBe("linh.nguyen@gmail.com")
  })

  it("keeps the whole domain and the start of the name, as W6.9 draws it", () => {
    const email = "nguyen.thi.minh.chau.2004@student.ueh.edu.vn"
    const shown = middleEllipsis(email, upTo(35))
    expect(shown).toBe("nguyen.thi.minh…@student.ueh.edu.vn")
    expect(shown.length).toBeLessThanOrEqual(35)
  })

  it("cuts in the middle when even the domain is too long", () => {
    const shown = middleEllipsis("a@very-long-subdomain.of.a-university.edu.vn", upTo(16))
    expect(shown.endsWith("edu.vn")).toBe(true)
    expect(shown).toContain("…")
    expect(shown.length).toBeLessThanOrEqual(16)
  })
})
