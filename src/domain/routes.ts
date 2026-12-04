export const APP_PREFIXES = [
  "/login",
  "/welcome",
  "/coach",
  "/paper",
  "/apply",
  "/settings",
  "/dev",
] as const

export type AppPrefix = (typeof APP_PREFIXES)[number]
