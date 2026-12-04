import { z } from "zod"

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().positive().default(8080),
    DATABASE_URL: z
      .string()
      .optional()
      .transform((value) => (value ? value : undefined)),
    /** Trust an `x-dev-user` header as the person until log-in exists. Never set in production. */
    DEV_USER_HEADER: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .refine((env) => env.NODE_ENV !== "production" || env.DATABASE_URL !== undefined, {
    path: ["DATABASE_URL"],
    message: "Production needs DATABASE_URL. PGlite is for development and tests only.",
  })

export type Env = z.infer<typeof schema>

export function parseEnv(source: Record<string, string | undefined>): Env {
  return schema.parse(source)
}
