import { z } from "zod"

const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true")

const optional = z
  .string()
  .optional()
  .transform((value) => (value ? value : undefined))

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  /**
   * Where this process runs. Test-only switches are refused in staging and production.
   * Unset, it reads NODE_ENV, so the production image fails closed.
   */
  DEPLOY_ENV: z.enum(["local", "preview", "staging", "production"]).optional(),
  PORT: z.coerce.number().int().positive().default(8080),
  DATABASE_URL: optional,
  /** The origin people open, such as https://opencv.me. OAuth redirects and CSRF checks use it. */
  APP_URL: optional,
  AUTH_SECRET: optional,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  /** Serve a mock OIDC provider behind "Continue with Google", for previews and lanes. */
  MOCK_OIDC: flag,
  /** `log` prints mail and, locally and on previews, keeps it readable at /api/dev/outbox. */
  MAIL_TRANSPORT: z.enum(["log", "resend"]).default("log"),
  /** Accept `log` mail on staging, which has no Resend key yet. Codes then appear in the logs. */
  ALLOW_LOG_MAIL: flag,
  RESEND_API_KEY: optional,
  MAIL_FROM: z.string().default("opencv <login@mail.opencv.me>"),
})

export type Env = z.infer<typeof schema> & { DEPLOY_ENV: DeployEnv }
type DeployEnv = NonNullable<z.infer<typeof schema>["DEPLOY_ENV"]>

export function parseEnv(source: Record<string, string | undefined>): Env {
  const parsed = schema.parse(source)
  const env: Env = {
    ...parsed,
    DEPLOY_ENV: parsed.DEPLOY_ENV ?? (parsed.NODE_ENV === "production" ? "production" : "local"),
  }
  const deployed = env.DEPLOY_ENV === "staging" || env.DEPLOY_ENV === "production"
  const problems = [
    env.NODE_ENV === "production" &&
      !env.DATABASE_URL &&
      "DATABASE_URL is missing, PGlite is for development and tests only",
    deployed && env.MOCK_OIDC && "MOCK_OIDC is on",
    deployed && !env.AUTH_SECRET && "AUTH_SECRET is missing",
    env.DEPLOY_ENV === "staging" &&
      env.MAIL_TRANSPORT === "log" &&
      !env.ALLOW_LOG_MAIL &&
      "MAIL_TRANSPORT is log and ALLOW_LOG_MAIL is not true",
    env.DEPLOY_ENV === "production" &&
      env.MAIL_TRANSPORT !== "resend" &&
      "MAIL_TRANSPORT is not resend",
    env.DEPLOY_ENV === "production" &&
      !env.APP_URL?.startsWith("https://") &&
      "APP_URL is not https",
    env.MAIL_TRANSPORT === "resend" && !env.RESEND_API_KEY && "RESEND_API_KEY is missing",
  ].filter(Boolean)
  if (problems.length > 0) {
    throw new Error(`refusing to start in ${env.DEPLOY_ENV}: ${problems.join(", ")}`)
  }
  return env
}

/** The outbox and the mock provider let anyone log in as anyone, so deployed servers never mount them. */
export function servesDevRoutes(env: Env): boolean {
  return env.DEPLOY_ENV === "local" || env.DEPLOY_ENV === "preview"
}
