import { z } from "zod"

export const UserId = z.uuid().brand<"UserId">()
export type UserId = z.infer<typeof UserId>
export const CommandId = z.uuid().brand<"CommandId">()
export type CommandId = z.infer<typeof CommandId>
export const ReceiptId = z.uuid().brand<"ReceiptId">()
export type ReceiptId = z.infer<typeof ReceiptId>
export const RunId = z.uuid().brand<"RunId">()
export type RunId = z.infer<typeof RunId>
/** Anthropic `tool_use.id`. Opaque and model-provided, used only as an idempotency seed. */
export type ToolUseId = string & z.$brand<"ToolUseId">

const NAMESPACE_OPENCV = "dfa62fa0-03d5-4193-a5a6-2f9b6a572cad"

/**
 * Ids a command creates. Each one is UUIDv5 over the person, the command id and a counter, so
 * the browser's optimistic run, the server's run and a replay all create the same ids, and two
 * people who send the same command id never create the same row.
 */
export interface IdSource {
  next<T extends string>(): T
}

export function idSourceFor(userId: UserId, commandId: CommandId): IdSource {
  let counter = 0
  return {
    next<T extends string>() {
      counter += 1
      return uuidV5(`${userId}:${commandId}:${counter}`) as T
    },
  }
}

/** A command id derived from what caused the write, for writes no person clicked. */
export function deriveCommandId(
  seed: { readonly kind: string } & Readonly<Record<string, string | number>>,
): CommandId {
  return uuidV5(`command:${stableStringify(seed)}`) as CommandId
}

/** JSON with object keys sorted, so equal values always hash the same. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`
}

export function uuidV5(name: string, namespace: string = NAMESPACE_OPENCV): string {
  const ns = namespace.replaceAll("-", "")
  const nameBytes = utf8(name)
  const input = new Uint8Array(16 + nameBytes.length)
  for (let i = 0; i < 16; i++) input[i] = Number.parseInt(ns.slice(i * 2, i * 2 + 2), 16)
  input.set(nameBytes, 16)
  const hash = sha1(input)
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x50
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(hash.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

// domain/ compiles without DOM or Node types, so it carries its own UTF-8 encoder and SHA-1.
function utf8(text: string): Uint8Array {
  const out: number[] = []
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0
    if (cp < 0x80) out.push(cp)
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63))
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63))
    else
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 63),
        0x80 | ((cp >> 6) & 63),
        0x80 | (cp & 63),
      )
  }
  return Uint8Array.from(out)
}

function sha1(message: Uint8Array): Uint8Array {
  const padded = new Uint8Array(((message.length + 8) >> 6) * 64 + 64)
  padded.set(message)
  padded[message.length] = 0x80
  const view = new DataView(padded.buffer)
  const bits = message.length * 8
  view.setUint32(padded.length - 8, Math.floor(bits / 2 ** 32))
  view.setUint32(padded.length - 4, bits >>> 0)

  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]
  const w = new Array<number>(80).fill(0)
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4)
    for (let i = 16; i < 80; i++) {
      const x = (w[i - 3] ?? 0) ^ (w[i - 8] ?? 0) ^ (w[i - 14] ?? 0) ^ (w[i - 16] ?? 0)
      w[i] = (x << 1) | (x >>> 31)
    }
    let [a, b, c, d, e] = h as [number, number, number, number, number]
    for (let i = 0; i < 80; i++) {
      const [f, k] =
        i < 20
          ? [(b & c) | (~b & d), 0x5a827999]
          : i < 40
            ? [b ^ c ^ d, 0x6ed9eba1]
            : i < 60
              ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc]
              : [b ^ c ^ d, 0xca62c1d6]
      const t = (((a << 5) | (a >>> 27)) + f + e + k + (w[i] ?? 0)) >>> 0
      e = d
      d = c
      c = ((b << 30) | (b >>> 2)) >>> 0
      b = a
      a = t
    }
    h[0] = ((h[0] ?? 0) + a) >>> 0
    h[1] = ((h[1] ?? 0) + b) >>> 0
    h[2] = ((h[2] ?? 0) + c) >>> 0
    h[3] = ((h[3] ?? 0) + d) >>> 0
    h[4] = ((h[4] ?? 0) + e) >>> 0
  }
  const out = new Uint8Array(20)
  const outView = new DataView(out.buffer)
  h.forEach((word, i) => outView.setUint32(i * 4, word))
  return out
}
