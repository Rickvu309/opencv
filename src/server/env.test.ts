import { describe, expect, it } from "vitest"
import { parseEnv } from "./env.ts"

const production = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://x/y",
  AUTH_SECRET: "s",
  MAIL_TRANSPORT: "resend",
  RESEND_API_KEY: "k",
  APP_URL: "https://opencv.me",
}

describe("parseEnv", () => {
  it("treats the production image as production when DEPLOY_ENV is unset", () => {
    expect(parseEnv(production).DEPLOY_ENV).toBe("production")
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(/refusing to start in production/)
  })

  it("refuses to boot the production image without DATABASE_URL", () => {
    expect(() => parseEnv({ ...production, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/)
    expect(() => parseEnv({ ...production, DATABASE_URL: "" })).toThrow(/DATABASE_URL/)
    expect(() =>
      parseEnv({ ...production, DEPLOY_ENV: "preview", DATABASE_URL: undefined }),
    ).toThrow(/DATABASE_URL/)
    expect(parseEnv({}).DATABASE_URL).toBeUndefined()
  })

  it("refuses the mock provider and a missing secret in staging and production", () => {
    expect(() => parseEnv({ ...production, MOCK_OIDC: "true" })).toThrow(/MOCK_OIDC is on/)
    expect(() =>
      parseEnv({ ...production, DEPLOY_ENV: "staging", AUTH_SECRET: undefined }),
    ).toThrow(/AUTH_SECRET is missing/)
  })

  it("allows the log transport and the mock provider on a preview", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://x/y",
      DEPLOY_ENV: "preview",
      MOCK_OIDC: "true",
    })
    expect(env.MAIL_TRANSPORT).toBe("log")
    expect(env.MOCK_OIDC).toBe(true)
  })
})
