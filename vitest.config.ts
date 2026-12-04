import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    // Each database test boots its own PGlite, which is slow when several boot at once.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
})
