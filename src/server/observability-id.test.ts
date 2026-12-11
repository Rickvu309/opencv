import { type Server, createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, expect, it, vi } from "vitest"
import { createObservability } from "./observability.ts"

// This id holds "06223867254", which the phone mask matched before the id left the scrub.
vi.mock("node:crypto", async (original) => ({
  ...(await original<typeof import("node:crypto")>()),
  randomUUID: () => "faa11fc8-b425-453a-9fdd-06223867254d",
}))

let receiver: Server
let origin = ""
const bodies: string[] = []
beforeAll(async () => {
  receiver = createServer((req, res) => {
    let body = ""
    req.on("data", (chunk) => {
      body += chunk
    })
    req.on("end", () => {
      bodies.push(body)
      res.end("{}")
    })
  })
  await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve))
  origin = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}`
})
afterAll(() => new Promise((resolve) => receiver.close(resolve)))

it("keeps an event id with a phone-like run of digits, so it matches the envelope header", async () => {
  const observability = createObservability({
    SENTRY_DSN: `${origin.replace("//", "//publickey@")}/42`,
    DEPLOY_ENV: "test",
  })
  observability.captureException(new Error("boom"))
  await observability.flush()
  const [header, , event] = (bodies[0] ?? "").split("\n").map((l) => JSON.parse(l))
  expect(header.event_id).toBe("faa11fc8b425453a9fdd06223867254d")
  expect(event.event_id).toBe(header.event_id)
})
