import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
mkdirSync(join(root, 'out'), { recursive: true })
const run = (name, cmd, args, env = {}) => {
  console.log(`\n== ${name}`)
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  return { name, status: r.status }
}
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const steps = [
  run('build', npx, ['vite', 'build'], { SPIKE_BUILT_AT: process.env.SPIKE_BUILT_AT ?? new Date().toISOString() }),
  run('g1b property test', process.execPath, ['test/g1b.property.mjs']),
  run('g1a proxy (does not count)', process.execPath, ['measure/g1a-proxy.mjs']),
  run('g1e keystroke cost', process.execPath, ['measure/g1e.mjs']),
]
const read = (f) => JSON.parse(readFileSync(join(root, 'out', f), 'utf8'))
const g1b = read('g1b-results.json')
const g1e = read('g1e-results.json')
const primary = g1e.runs.filter((r) => r.label.startsWith('primary'))
const summary = {
  steps,
  g1b: { passed: g1b.passed, runs: g1b.runs, failedClauses: g1b.failedClauses },
  g1aProxy: read('g1a-proxy.json').summary,
  g1ePrimary: primary.map((r) => ({ label: r.label, editorP50: r.editor.p50, editorP95: r.editor.p95, bareP50: r.bare.p50, bareP95: r.bare.p95, deltaP50: r.deltaP50, deltaP95: r.deltaP95 })),
}
writeFileSync(join(root, 'out', 'summary.json'), JSON.stringify(summary, null, 2))
console.log(JSON.stringify(summary, null, 2))
process.exit(steps.every((s) => s.status === 0) ? 0 : 1)
