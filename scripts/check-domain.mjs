// Compiles src/domain on its own, with no DOM or Node types, and fails if the program
// reaches any file outside src/domain other than a dependency.
import { execFileSync } from "node:child_process"
import { relative, resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const tsc = resolve(root, "node_modules/.bin/tsc")
const run = (args) =>
  execFileSync(tsc, ["-p", "tsconfig.domain.json", ...args], { cwd: root, encoding: "utf8" })

const outside = run(["--listFilesOnly"])
  .split("\n")
  .map((file) => file.trim())
  .filter((file) => file && !file.includes("/node_modules/"))
  .map((file) => relative(root, file))
  .filter((file) => !file.startsWith("src/domain/"))

if (outside.length > 0) {
  console.error("src/domain imports files outside src/domain:")
  for (const file of outside) console.error(`  ${file}`)
  process.exit(1)
}

try {
  run(["--noEmit"])
} catch (error) {
  console.error(error.stdout || error.message)
  process.exit(1)
}
console.log("src/domain compiles alone")
