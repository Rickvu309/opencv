// OC-01 perf probe. Times cold boots of the built image, from `docker run` to `/health` 200,
// interleaved with boots of a bare `node -e` HTTP server in the same image as the floor.
// Fails when the median app boot exceeds the bare median by more than 3 s, or the image
// exceeds 1.6 GB.
//
// usage: node scripts/boot-probe.mjs [--image opencv:probe] [--build] [--runs 5]

import { spawnSync } from "node:child_process"
import { parseArgs } from "node:util"

const { values } = parseArgs({
  options: {
    image: { type: "string", default: "opencv:probe" },
    build: { type: "boolean", default: false },
    runs: { type: "string", default: "5" },
  },
})

const image = values.image
const runs = Number(values.runs)
const docker = process.env.DOCKER ?? "docker"
const maxGapMs = 3000
const maxImageBytes = 1.6e9
const bootTimeoutMs = 60_000
const tag = `opencv-probe-${process.pid}`
const network = tag
const postgres = `${tag}-pg`
const bareServer =
  "require('node:http').createServer((q,s)=>s.end('ok')).listen(Number(process.env.PORT))"

function run(args, { allowFail = false } = {}) {
  const result = spawnSync(docker, args, { encoding: "utf8" })
  if (result.status !== 0 && !allowFail) {
    throw new Error(`${docker} ${args.join(" ")} failed: ${result.stderr || result.stdout}`)
  }
  return result.stdout.trim()
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(check, label) {
  const deadline = performance.now() + bootTimeoutMs
  while (performance.now() < deadline) {
    if (await check()) return
    await sleep(25)
  }
  throw new Error(`timed out waiting for ${label}`)
}

async function healthy(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`)
    return response.status === 200
  } catch {
    return false
  }
}

async function boot(name, extraArgs, command) {
  const started = performance.now()
  run([
    "run",
    "--detach",
    "--name",
    name,
    "--network",
    network,
    "--publish",
    "127.0.0.1::8080",
    "--env",
    "PORT=8080",
    ...extraArgs,
    image,
    ...command,
  ])
  const port = run(["port", name, "8080/tcp"]).split("\n")[0].split(":").pop()
  await waitFor(() => healthy(port), `${name} /health`)
  const elapsed = performance.now() - started
  run(["rm", "--force", name])
  return elapsed
}

function freshDatabase() {
  const psql = (sql) => run(["exec", postgres, "psql", "-U", "opencv", "-d", "postgres", "-c", sql])
  psql("DROP DATABASE IF EXISTS opencv_probe WITH (FORCE)")
  psql("CREATE DATABASE opencv_probe")
}

function median(samples) {
  const sorted = [...samples].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function imageBytes() {
  const inspected = Number(run(["image", "inspect", image, "--format", "{{.Size}}"]))
  // The containerd image store reports compressed content in .Size, so also measure the
  // unpacked root filesystem and take the larger number.
  const unpacked = Number(
    run(["run", "--rm", "--entrypoint", "sh", image, "-c", "du -sxb / | cut -f1"]),
  )
  return { inspected, unpacked, bytes: Math.max(inspected, unpacked) }
}

async function main() {
  if (values.build) run(["build", "--tag", image, "."])

  run(["network", "create", network])
  run([
    "run",
    "--detach",
    "--name",
    postgres,
    "--network",
    network,
    "--env",
    "POSTGRES_USER=opencv",
    "--env",
    "POSTGRES_PASSWORD=opencv",
    "--env",
    "POSTGRES_DB=opencv",
    "postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9",
  ])
  await waitFor(async () => {
    const ready = spawnSync(docker, ["exec", postgres, "pg_isready", "-U", "opencv"])
    return ready.status === 0
  }, "postgres")
  // pg_isready can pass during the init restart; a real query settles it.
  await waitFor(async () => {
    const query = spawnSync(docker, ["exec", postgres, "psql", "-U", "opencv", "-c", "select 1"])
    return query.status === 0
  }, "postgres query")

  const bare = []
  const app = []
  for (let i = 1; i <= runs; i++) {
    bare.push(await boot(`${tag}-bare-${i}`, [], ["node", "-e", bareServer]))
    freshDatabase()
    app.push(
      await boot(
        `${tag}-app-${i}`,
        [
          "--env",
          `DATABASE_URL=postgres://opencv:opencv@${postgres}:5432/opencv_probe`,
          "--env",
          "COACH_RUNTIME=fake",
          "--env",
          "MAIL_TRANSPORT=log",
        ],
        [],
      ),
    )
    console.log(`run ${i}: bare ${bare.at(-1).toFixed(0)} ms, app ${app.at(-1).toFixed(0)} ms`)
  }

  const bareMedian = median(bare)
  const appMedian = median(app)
  const gap = appMedian - bareMedian
  const size = imageBytes()
  const failures = []
  if (gap > maxGapMs) failures.push(`median boot gap ${gap.toFixed(0)} ms > ${maxGapMs} ms`)
  if (size.bytes > maxImageBytes) {
    failures.push(`image ${(size.bytes / 1e9).toFixed(2)} GB > ${maxImageBytes / 1e9} GB`)
  }

  console.log(
    JSON.stringify(
      {
        image,
        runs,
        bareMs: bare.map(Math.round),
        appMs: app.map(Math.round),
        bareMedianMs: Math.round(bareMedian),
        appMedianMs: Math.round(appMedian),
        gapMs: Math.round(gap),
        imageInspectBytes: size.inspected,
        imageUnpackedBytes: size.unpacked,
        imageGB: Number((size.bytes / 1e9).toFixed(3)),
        pass: failures.length === 0,
        failures,
      },
      null,
      2,
    ),
  )
  return failures.length === 0
}

function cleanup() {
  const names = run(["ps", "--all", "--quiet", "--filter", `name=${tag}`], { allowFail: true })
  if (names) run(["rm", "--force", ...names.split("\n")], { allowFail: true })
  run(["network", "rm", network], { allowFail: true })
}

let ok = false
try {
  ok = await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
} finally {
  cleanup()
}
process.exit(ok ? 0 : 1)
