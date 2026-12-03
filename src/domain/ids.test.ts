import { describe, expect, it } from "vitest"
import {
  CommandId,
  UserId,
  deriveCommandId,
  idSourceFor,
  stableStringify,
  uuidV5,
} from "./ids.ts"

const DNS_NAMESPACE = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"

const linh = UserId.parse("1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b")

/** A fixed-seed uuid stream, so a failure names the exact inputs. */
function seededUuids(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return uuidV5(`seed:${state}`)
  }
}

describe("ids", () => {
  it("computes RFC 9562 UUIDv5", () => {
    expect(uuidV5("www.example.com", DNS_NAMESPACE)).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2")
    expect(uuidV5("Nguyễn", DNS_NAMESPACE)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
  })

  it("creates the same ids for the same person and command id", () => {
    const commandId = CommandId.parse("0b5e4b0e-62a4-4d43-9b8c-2b6c1e7f9a10")
    const a = idSourceFor(linh, commandId)
    const b = idSourceFor(linh, commandId)
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()])
    expect(new Set([a.next(), a.next()]).size).toBe(2)
  })

  it("derives a command id from its cause, whatever the key order", () => {
    expect(deriveCommandId({ kind: "quiet_sweep", jobId: "j1", since: "2026-11-01" })).toBe(
      deriveCommandId({ since: "2026-11-01", jobId: "j1", kind: "quiet_sweep" }),
    )
    expect(stableStringify({ b: 1, a: [{ d: 2, c: 3 }] })).toBe('{"a":[{"c":3,"d":2}],"b":1}')
  })

  it("never creates the same id for two people who send the same command id", () => {
    const uuid = seededUuids(17)
    for (let round = 0; round < 500; round++) {
      const commandId = CommandId.parse(uuid())
      const a = idSourceFor(UserId.parse(uuid()), commandId)
      const b = idSourceFor(UserId.parse(uuid()), commandId)
      const mine = new Set(Array.from({ length: 4 }, () => a.next()))
      for (let i = 0; i < 4; i++) expect(mine.has(b.next())).toBe(false)
    }
  })
})
