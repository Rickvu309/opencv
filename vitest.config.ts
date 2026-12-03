import { lingui } from "@lingui/vite-plugin"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [lingui({ macroTransform: true })],
  test: {
    setupFiles: ["src/web/i18n/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
    // Each database test boots its own PGlite, which is slow when several boot at once.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
})
