// The browser may reach only kernel/ and, per context, shared.ts + the files it re-exports.
// tsc follows imports, so listing the files tsconfig.web.json compiled shows any leak.
import { execSync } from "node:child_process"
const allowed = /\/src\/(stubs\/|kernel\/|usage\/web-usage\.ts|[a-z]+\/(shared|stages|model|contracts)\.ts)/
const files = execSync("npx tsc --listFilesOnly -p tsconfig.web.json", { encoding: "utf8" }).split("\n").filter((f) => f.includes("/src/"))
const leaks = files.filter((f) => !allowed.test(f))
if (leaks.length) { console.error("server files reachable from the browser:\n" + leaks.join("\n")); process.exit(1) }
console.log(`web closure ok (${files.length} files)`)
