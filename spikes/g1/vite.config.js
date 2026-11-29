import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  base: './',
  define: {
    SPIKE_VERSIONS: JSON.stringify({
      builtAt: process.env.SPIKE_BUILT_AT ?? 'unset',
      pins: { ...pkg.dependencies, vite: pkg.devDependencies.vite },
    }),
  },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, target: 'es2022' },
})
