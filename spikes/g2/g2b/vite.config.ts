import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
export default defineConfig({
  root: "g2b",
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
})
