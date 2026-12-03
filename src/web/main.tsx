import { activateLocale, resolveLocale } from "./i18n/locale.ts"

// Copy constants are read when their modules load, so the catalog is active before any of them.
await activateLocale(resolveLocale())
await import("./app.tsx")
