import { describe, expect, it } from "vitest"
import { parseEnv } from "./env.ts"

describe("parseEnv", () => {
  it("refuses to boot production without DATABASE_URL", () => {
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/)
    expect(() => parseEnv({ NODE_ENV: "production", DATABASE_URL: "" })).toThrow(/DATABASE_URL/)
  })

  it("boots production with DATABASE_URL and development without it", () => {
    expect(parseEnv({ NODE_ENV: "production", DATABASE_URL: "postgres://x/y" }).DATABASE_URL).toBe(
      "postgres://x/y",
    )
    expect(parseEnv({}).DATABASE_URL).toBeUndefined()
  })
})
