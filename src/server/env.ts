import { z } from "zod"

const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true")

const optional = z
  .string()
  .optional()
  .transform((value) => (value ? value : undefined))

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    /** Where this process runs. Test-only switches are refused in production. */
    DEPLOY_ENV: z.enum(["local", "preview", "staging", "production"]).default("local"),
    PORT: z.coerce.number().int().positive().default(8080),
    DATABASE_URL: optional,
    /** The origin people open, such as https://opencv.me. OAuth redirects and CSRF checks use it. */
    APP_URL: optional,
    AUTH_SECRET: optional,
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    /** Serve a mock OIDC provider behind "Continue with Google", for previews and lanes. */
    MOCK_OIDC: flag,
    /** `log` prints mail and keeps it readable at /api/dev/outbox. */
    MAIL_TRANSPORT: z.enum(["log", "resend"]).default("log"),
    RESEND_API_KEY: optional,
    MAIL_FROM: z.string().default("opencv <login@mail.opencv.me>"),
  })
  .refine((env) => env.NODE_ENV !== "production" || env.DATABASE_URL !== undefined, {
    path: ["DATABASE_URL"],
    message: "Production needs DATABASE_URL. PGlite is for development and tests only.",
  })

export type Env = z.infer<typeof schema>

export function parseEnv(source: Record<string, string | undefined>): Env {
  const env = schema.parse(source)
  if (env.DEPLOY_ENV === "production") {
    const problems = [
      env.MOCK_OIDC && "MOCK_OIDC is on",
      env.MAIL_TRANSPORT !== "resend" && "MAIL_TRANSPORT is not resend",
      !env.RESEND_API_KEY && "RESEND_API_KEY is missing",
      !env.AUTH_SECRET && "AUTH_SECRET is missing",
      !env.APP_URL?.startsWith("https://") && "APP_URL is not https",
    ].filter(Boolean)
    if (problems.length > 0)
      throw new Error(`refusing to start in production: ${problems.join(", ")}`)
  }
  if (env.MAIL_TRANSPORT === "resend" && !env.RESEND_API_KEY) {
    throw new Error("MAIL_TRANSPORT=resend needs RESEND_API_KEY")
  }
  return env
}
