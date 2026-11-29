#!/usr/bin/env node
// Screenshots a route and writes a pixelmatch diff against its reference.
//
//   node tests/parity/diff.mjs --route /dev/kit
//   node tests/parity/diff.mjs --route /apply --fixture linh --board W5.3
//
// The reference is the board export (tests/parity/boards/<id>.png, from export-boards.mjs) when
// --board is given. Otherwise it is the last accepted screenshot, tests/parity/out/<name>.base.png,
// which the first run creates and --update replaces. A person reviews the diff; it never fails CI.
import { execFileSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { chromium } from "@playwright/test"
import pixelmatch from "pixelmatch"
import { PNG } from "pngjs"

const here = import.meta.dirname
const outDir = join(here, "out")
const { values: args } = parseArgs({
  options: {
    route: { type: "string" },
    fixture: { type: "string" },
    board: { type: "string" },
    name: { type: "string" },
    "base-url": { type: "string" },
    size: { type: "string" },
    update: { type: "boolean", default: false },
  },
})

if (!args.route?.startsWith("/")) {
  console.error("usage: node tests/parity/diff.mjs --route /path [--fixture f] [--board W5.3]")
  process.exit(2)
}

const { boards } = JSON.parse(readFileSync(join(here, "boards.json"), "utf8"))
const board = args.board ? boards.find((b) => b.id === args.board) : undefined
if (args.board && !board) throw new Error(`no board ${args.board} in boards.json`)

const name = args.name ?? board?.id ?? args.route.split("/").filter(Boolean).at(-1) ?? "root"
const [width, height] = (args.size ?? (board ? `${board.width}x${board.height}` : "1440x900"))
  .split("x")
  .map(Number)
const baseUrl = args["base-url"] ?? process.env.PARITY_BASE_URL ?? "http://localhost:8080"

if (args.fixture) execFileSync("pnpm", ["seed", args.fixture], { stdio: "inherit" })

mkdirSync(outDir, { recursive: true })
const shotPath = join(outDir, `${name}.png`)
const diffPath = join(outDir, `${name}.diff.png`)

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  await page.goto(new URL(args.route, baseUrl).href, { waitUntil: "networkidle" })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: shotPath, animations: "disabled" })
} finally {
  await browser.close()
}

const referencePath = board
  ? join(here, "boards", `${board.id}.png`)
  : join(outDir, `${name}.base.png`)
if (board && !existsSync(referencePath)) {
  throw new Error(
    `${referencePath} is missing: run tests/parity/export-boards.mjs --only ${board.id}`,
  )
}
if (!board && (args.update || !existsSync(referencePath))) copyFileSync(shotPath, referencePath)

const actual = PNG.sync.read(readFileSync(shotPath))
const expected = PNG.sync.read(readFileSync(referencePath))
if (actual.width !== expected.width || actual.height !== expected.height) {
  throw new Error(
    `screenshot is ${actual.width}x${actual.height} but ${referencePath} is ${expected.width}x${expected.height}`,
  )
}
const diff = new PNG({ width: actual.width, height: actual.height })
const changed = pixelmatch(expected.data, actual.data, diff.data, actual.width, actual.height, {
  threshold: 0.1,
})
writeFileSync(diffPath, PNG.sync.write(diff))
const share = ((changed / (actual.width * actual.height)) * 100).toFixed(2)
console.log(`${name}: ${changed} pixels differ (${share}%) from ${referencePath}`)
console.log(`screenshot ${shotPath}`)
console.log(`diff       ${diffPath}`)
