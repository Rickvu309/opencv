import { activateLocale, resolveLocale } from "./i18n/locale.ts"

// Copy constants are read when their modules load, so the app loads once the catalog is active.
// index.html preloads the app chunk, so it downloads while the catalog does. No top-level await:
// it makes the bundler split and wrap every module, about 11 KB gzip on each route.
void activateLocale(resolveLocale()).then(() => import("./app.tsx"))
