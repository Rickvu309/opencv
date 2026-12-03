import { mkdirSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { BUGS, RULES, type Bug, type Rule } from "./client.ts"
import { PROFILES, type ProfileName } from "./harness.ts"
import { runMany } from "./run.ts"

const args = process.argv.slice(2)
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}

const seed = Number(flag("seed", "20261129"))
const sequences = Number(flag("sequences", "1000"))
const bug = (flag("bug") ?? null) as Bug | null
const rule = (flag("rule") ?? "advance") as Rule
if (!RULES.includes(rule)) {
  console.error(`unknown rule ${rule}; choose one of ${RULES.join(", ")}`)
  process.exit(2)
}
const profile = (flag("profile") ?? "busy") as ProfileName
if (!(profile in PROFILES)) {
  console.error(`unknown profile ${profile}; choose one of ${Object.keys(PROFILES).join(", ")}`)
  process.exit(2)
}
const realtime = args.includes("--realtime")
const concurrency = Number(flag("concurrency", realtime ? "100" : "1"))
const out = flag("out")
const expectViolations = args.includes("--expect-violations")

if (bug && !BUGS.includes(bug)) {
  console.error(`unknown bug ${bug}; choose one of ${BUGS.join(", ")}`)
  process.exit(2)
}

const summary = await runMany({ seed, sequences, bug, rule, profile, realtime, concurrency })
if (out) {
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(summary, null, 2) + "\n")
}

const line = `G2C rule=${rule} profile=${profile} bug=${bug ?? "none"} seed=${seed} sequences=${sequences} frames=${summary.frames} violating_sequences=${summary.sequencesWithViolations} ${JSON.stringify(summary.violationsByKind)} digest=${summary.digest.slice(0, 16)} ${summary.elapsedMs}ms`
console.log(line)
if (summary.sequencesWithViolations > 0) {
  const f = summary.firstViolations[0]
  console.log(`FIRST VIOLATION sequence=${f.sequence}: ${JSON.stringify(f.violation)}`)
  console.log(f.eventLog.slice(0, 60).join("\n"))
}
const failed = expectViolations ? summary.sequencesWithViolations === 0 : summary.sequencesWithViolations > 0
if (failed) {
  console.error(expectViolations ? "HARNESS FAILED TO CATCH THE DELIBERATE BUG" : "INVARIANT VIOLATED")
  process.exit(1)
}
