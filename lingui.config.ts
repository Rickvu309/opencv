import { defineConfig } from "@lingui/conf"
import { formatter } from "@lingui/format-po"

export default defineConfig({
  sourceLocale: "en",
  locales: ["en", "vi"],
  catalogs: [
    {
      path: "<rootDir>/src/web/i18n/locales/{locale}/messages",
      include: ["<rootDir>/src/web"],
      exclude: ["**/*.test.*", "<rootDir>/src/web/routes/dev.*"],
    },
  ],
  format: formatter({ lineNumbers: false }),
  orderBy: "messageId",
  runtimeConfigModule: { Trans: ["#i18n/trans", "Trans"] },
})
