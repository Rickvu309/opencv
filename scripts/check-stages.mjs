// Fails on a stage id written as a string literal outside src/domain/apply, so the stage
// table stays the only declaration of stages. Tests and generated migrations are exempt.
import { readFileSync, readdirSync } from "node:fs"
import { join, relative, resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const src = join(root, "src")
const { STAGES } = await import("../src/domain/apply/stages.ts")
const literal = new RegExp(`(["'\`])(${STAGES.map((s) => s.id).join("|")})\\1`, "g")
const exempt = (file) =>
  file.startsWith("src/domain/apply/") ||
  file.startsWith("src/server/db/migrations/") ||
  file === "src/web/routeTree.gen.ts" ||
  /\.test\.tsx?$/.test(file)

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* files(path)
    else if (/\.(ts|tsx|mjs)$/.test(entry.name)) yield path
  }
}

const found = []
for (const path of files(src)) {
  const file = relative(root, path)
  if (exempt(file)) continue
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const match of line.matchAll(literal)) found.push(`${file}:${i + 1} ${match[0]}`)
    })
}

if (found.length > 0) {
  console.error("Stage literals outside src/domain/apply. Use STAGE or STAGES instead:")
  for (const hit of found) console.error(`  ${hit}`)
  process.exit(1)
}
console.log("no stage literals outside src/domain/apply")
