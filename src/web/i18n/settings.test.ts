import { describe, expect, it } from "vitest"
import { PRO_PERKS as PRICING_PRO_PERKS } from "../../domain/coach/plans.ts"
import { PRO_PERKS, SETTINGS } from "./settings.ts"

const proCopy = () =>
  [
    ...Object.values(SETTINGS.usage),
    ...Object.values(SETTINGS.billing),
    ...Object.values(SETTINGS.waitlist),
    SETTINGS.billing.waitingFor("linh@example.com"),
    ...PRO_PERKS,
  ].filter((v): v is string => typeof v === "string")

describe("Pro copy in Settings", () => {
  it("lists the same Pro perks as the pricing page", () => {
    expect(PRO_PERKS).toEqual(PRICING_PRO_PERKS)
  })

  it("never offers Pro as something to buy while it is waitlist-only", () => {
    for (const line of proCopy()) expect(line).not.toMatch(/upgrade|cancel anytime/i)
  })

  it("uses curly apostrophes", () => {
    for (const line of proCopy()) expect(line).not.toContain("'")
  })
})
