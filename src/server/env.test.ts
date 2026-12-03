import { describe, expect, it } from "vitest"
import { parseEnv, servesDevRoutes } from "./env.ts"

const production = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://x/y",
  AUTH_SECRET: "s",
  MAIL_TRANSPORT: "resend",
  RESEND_API_KEY: "k",
  ANTHROPIC_API_KEY: "k",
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

  it("refuses log mail on staging unless ALLOW_LOG_MAIL says it is meant", () => {
    const staging = { ...production, DEPLOY_ENV: "staging", MAIL_TRANSPORT: "log" }
    expect(() => parseEnv(staging)).toThrow(/MAIL_TRANSPORT is log/)
    expect(() => parseEnv({ ...staging, MAIL_TRANSPORT: undefined })).toThrow(/MAIL_TRANSPORT/)
    expect(parseEnv({ ...staging, ALLOW_LOG_MAIL: "true" }).MAIL_TRANSPORT).toBe("log")
    expect(() =>
      parseEnv({ ...production, MAIL_TRANSPORT: "log", ALLOW_LOG_MAIL: "true" }),
    ).toThrow(/MAIL_TRANSPORT is not resend/)
  })

  it("serves the dev routes only locally and on previews", () => {
    expect(servesDevRoutes(parseEnv({}))).toBe(true)
    expect(servesDevRoutes(parseEnv({ ...production, DEPLOY_ENV: "preview" }))).toBe(true)
    const staging = parseEnv({
      ...production,
      DEPLOY_ENV: "staging",
      MAIL_TRANSPORT: "log",
      ALLOW_LOG_MAIL: "true",
    })
    expect(servesDevRoutes(staging)).toBe(false)
    expect(servesDevRoutes(parseEnv(production))).toBe(false)
  })

  it("runs the fake model without a key and refuses it in production", () => {
    expect(parseEnv({}).COACH_RUNTIME).toBe("fake")
    expect(parseEnv(production).COACH_RUNTIME).toBe("anthropic")
    expect(() => parseEnv({ ...production, ANTHROPIC_API_KEY: undefined })).toThrow(
      /COACH_RUNTIME is fake/,
    )
    expect(() => parseEnv({ ...production, COACH_RUNTIME: "fake" })).toThrow(
      /COACH_RUNTIME is fake/,
    )
    expect(() => parseEnv({ COACH_RUNTIME: "anthropic" })).toThrow(/ANTHROPIC_API_KEY is missing/)
  })
})
