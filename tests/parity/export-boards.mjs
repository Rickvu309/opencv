#!/usr/bin/env node
// Exports every board in boards.json from the Brilliant canvas to tests/parity/boards/<id>.png
// and checks each PNG's size against the board's.
//
//   node tests/parity/export-boards.mjs                    drive Brilliant through its MCP server
//   node tests/parity/export-boards.mjs --from <dir>       take PNGs exported by hand (Cmd+E)
//   node tests/parity/export-boards.mjs --only W5.3,W5.13  limit to some boards
//   node tests/parity/export-boards.mjs --check            only check what is already exported
//
// The MCP path needs the Brilliant desktop app (or a paired tab) with the OpenCV project.
// BRILLIANT_PROJECT names the project (default "OpenCV"), BRILLIANT_MCP the server command.
import { spawn } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { PNG } from "pngjs"

const here = import.meta.dirname
const outDir = join(here, "boards")
const { values: args } = parseArgs({
  options: {
    from: { type: "string" },
    only: { type: "string" },
    check: { type: "boolean", default: false },
  },
})

const { canvas, boards: allBoards } = JSON.parse(readFileSync(join(here, "boards.json"), "utf8"))
const only = args.only?.split(",").map((id) => id.trim())
const boards = only ? allBoards.filter((board) => only.includes(board.id)) : allBoards
if (only && boards.length !== only.length) {
  const known = new Set(boards.map((board) => board.id))
  throw new Error(`unknown board ids: ${only.filter((id) => !known.has(id)).join(", ")}`)
}

mkdirSync(outDir, { recursive: true })

if (args.from) copyFromDir(args.from)
else if (!args.check) await exportWithMcp()

process.exitCode = check() ? 0 : 1

function copyFromDir(dir) {
  const files = readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".png"))
  for (const board of boards) {
    const file = files.find((name) =>
      new RegExp(`^${board.id.replace(".", "\\.")}(\\D|$)`).test(name),
    )
    if (file) copyFileSync(join(dir, file), join(outDir, `${board.id}.png`))
  }
}

function check() {
  let ok = 0
  for (const board of boards) {
    const file = join(outDir, `${board.id}.png`)
    if (!existsSync(file)) {
      console.log(`missing  ${board.id} ${board.name}`)
      continue
    }
    const { width, height } = PNG.sync.read(readFileSync(file))
    if (width === board.width && height === board.height) ok++
    else
      console.log(`size     ${board.id} is ${width}x${height}, want ${board.width}x${board.height}`)
  }
  console.log(`${ok} of ${boards.length} boards exported at their size into ${outDir}`)
  return ok === boards.length
}

async function exportWithMcp() {
  const project = process.env.BRILLIANT_PROJECT ?? "OpenCV"
  const command = (process.env.BRILLIANT_MCP ?? "npx -y @brilliant-hq/mcp@0.1.11").split(" ")
  const mcp = connect(command)
  try {
    await mcp.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "opencv-parity", version: "1.0.0" },
    })
    mcp.notify("notifications/initialized")
    const init = await mcp.tool("init", { project, vision: false, agentName: "opencv parity" })
    const sessionId = init.match(/session\s*id\W+([\w:-]+)/i)?.[1]
    if (!sessionId)
      throw new Error(`no session id in Brilliant's init answer:\n${init.slice(0, 800)}`)

    const canvasPath = canvas.replace(/\.bl$/, "")
    const canvasId = init.match(/sessionCanvasId\W+([\w/.-]+)/)?.[1] ?? canvasPath
    for (const board of boards) {
      const found = await mcp.tool("read", {
        sessionId,
        project,
        paths: [canvasPath],
        query: board.id,
        format: "summary",
      })
      const id = boardElementId(found, board.id)
      if (!id) {
        console.log(`not found ${board.id}: ${found.slice(0, 300)}`)
        continue
      }
      try {
        const answer = await mcp.tool("export", {
          sessionId,
          project,
          canvasId,
          ids: [id],
          format: "png",
          scale: 1,
          outputPath: join(outDir, `${board.id}.png`),
        })
        console.log(`exported ${board.id} ${answer.split("\n")[0]}`)
      } catch (error) {
        console.log(`failed   ${board.id}: ${error.message}`)
      }
    }
  } finally {
    mcp.close()
  }
}

// The summary is a JSON line of elements; the board is the element whose name starts with its id.
function boardElementId(summary, boardId) {
  const name = new RegExp(`^${boardId.replace(".", "\\.")}(\\s|$)`)
  const elements = summary
    .split("\n")
    .filter((row) => row.startsWith("{"))
    .flatMap((row) => JSON.parse(row).elements ?? [])
    .filter((element) => name.test(element.name))
  return (elements.find((element) => !element.parentId) ?? elements[0])?.id
}

function connect([bin, ...rest]) {
  const child = spawn(bin, rest, { stdio: ["pipe", "pipe", "inherit"] })
  const pending = new Map()
  let nextId = 1
  let buffer = ""
  child.stdout.setEncoding("utf8")
  child.stdout.on("data", (chunk) => {
    buffer += chunk
    for (let end = buffer.indexOf("\n"); end >= 0; end = buffer.indexOf("\n")) {
      const line = buffer.slice(0, end).trim()
      buffer = buffer.slice(end + 1)
      if (!line) continue
      const message = JSON.parse(line)
      const waiter = pending.get(message.id)
      if (!waiter) continue
      pending.delete(message.id)
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error)))
      else waiter.resolve(message.result)
    }
  })
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`)
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`${method}: no answer in 60 s`))
      }, 60_000)
      pending.set(id, {
        resolve: (value) => (clearTimeout(timer), resolve(value)),
        reject: (error) => (clearTimeout(timer), reject(error)),
      })
      send({ id, method, params })
    })
  return {
    request,
    notify: (method, params) => send({ method, params }),
    async tool(name, input) {
      const result = await request("tools/call", { name, arguments: input })
      const text = (result.content ?? [])
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("\n")
      if (result.isError) throw new Error(`${name}: ${text}`)
      return text
    },
    close: () => child.kill(),
  }
}
