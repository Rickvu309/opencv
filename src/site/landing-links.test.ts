import { describe, expect, it } from "vitest"

import { HELP_TOPICS } from "./kept/help/help-copy.ts"
import { LANDING_PRODUCTS } from "./kept/landing-copy.ts"
import { formatSiteDate } from "./kept/site-date.ts"

describe("landing product links", () => {
  it("each opens its own Help section", () => {
    const topics = new Set(HELP_TOPICS.map((topic) => topic.id as string))
    const hrefs = LANDING_PRODUCTS.map((product) => product.link.href)
    expect(new Set(hrefs).size).toBe(LANDING_PRODUCTS.length)
    for (const product of LANDING_PRODUCTS) {
      expect(product.link.href).toBe(`/help#${product.id}`)
      expect(topics.has(product.id)).toBe(true)
      expect(product.link.label).toContain(product.title)
    }
  })
})

describe("site dates", () => {
  it("use one format on every page", () => {
    expect(formatSiteDate("2026-12-03")).toBe("Dec 3, 2026")
    expect(formatSiteDate("2026-10-07")).toBe("Oct 7, 2026")
  })
})
