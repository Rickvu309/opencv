import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export const SITE_ASSETS = "_site"

// The site's own build. `prerender.ts` runs it twice: once for the browser bundle, and once
// as an SSR build that renders each page to HTML.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: fileURLToPath(new URL("../../dist/site", import.meta.url)),
    emptyOutDir: true,
    assetsDir: SITE_ASSETS,
    manifest: true,
    rollupOptions: { input: fileURLToPath(new URL("./client.tsx", import.meta.url)) },
  },
})
