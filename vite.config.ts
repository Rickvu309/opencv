import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import { lingui } from "@lingui/vite-plugin"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { type Plugin, defineConfig } from "vite"

/** main.tsx imports the app after the catalog loads; preloading it here keeps that from being a waterfall. */
const preloadApp: Plugin = {
  name: "opencv-preload-app",
  apply: "build",
  transformIndexHtml(_html, ctx) {
    const app = Object.values(ctx.bundle ?? {}).find(
      (c) => c.type === "chunk" && c.facadeModuleId?.endsWith("/src/web/app.tsx"),
    )
    if (app?.type !== "chunk") throw new Error("opencv-preload-app: no app.tsx chunk")
    const link = (rel: string, file: string) => ({
      tag: "link",
      attrs: { rel, crossorigin: true, href: `/${file}` },
      injectTo: "head" as const,
    })
    return [
      ...[app.fileName, ...app.imports].map((file) => link("modulepreload", file)),
      ...[...(app.viteMetadata?.importedCss ?? [])].map((file) => link("stylesheet", file)),
    ]
  },
}

export default defineConfig({
  root: fileURLToPath(new URL("./src/web", import.meta.url)),
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: fileURLToPath(new URL("./src/web/routes", import.meta.url)),
      generatedRouteTree: fileURLToPath(new URL("./src/web/routeTree.gen.ts", import.meta.url)),
    }),
    react(),
    lingui({ macroTransform: true, failOnMissing: true, failOnCompileError: true }),
    tailwindcss(),
    preloadApp,
  ],
  build: {
    outDir: fileURLToPath(new URL("./dist/web", import.meta.url)),
    emptyOutDir: true,
  },
})
