import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { brotliDecompressSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { FONTS } from "../../../domain/paper/templates.ts"
import { FONT_FACES } from "./fonts.ts"

const here = import.meta.dirname
/** Every Vietnamese letter, upper and lower case, and the name the live lane types. */
const VIETNAMESE =
  "ĂÂĐÊÔƠƯăâđêôơư" +
  "ÀÁẢÃẠẰẮẲẴẶẦẤẨẪẬÈÉẺẼẸỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌỒỐỔỖỘỜỚỞỠỢÙÚỦŨỤỪỨỬỮỰỲÝỶỸỴ" +
  "àáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ" +
  "Nguyễn Văn Tuấn"

describe("the Font menu's faces", () => {
  it("lists every face the document can name", () => {
    expect(Object.keys(FONT_FACES).sort()).toEqual([...FONTS].sort())
  })

  for (const id of FONTS) {
    it(`${FONT_FACES[id].label} covers Vietnamese at every shipped weight`, () => {
      const dir = id === "inter" ? here : join(here, "faces")
      const files = readdirSync(dir).filter(
        (f) => f.startsWith(`${FONT_FACES[id].files}-`) && f.endsWith(".woff2"),
      )
      const weights = new Set(files.map((f) => f.match(/-(\d+|wght)-normal/)![1]))
      expect(weights.size).toBeGreaterThan(0)
      for (const weight of weights) {
        const covered = new Set<number>()
        for (const f of files.filter((f) => f.includes(`-${weight}-normal`))) {
          for (const cp of cmapOf(readFileSync(join(dir, f)))) covered.add(cp)
        }
        const missing = [...new Set(VIETNAMESE.replaceAll(" ", ""))].filter(
          (ch) => !covered.has(ch.codePointAt(0)!),
        )
        expect(missing, `${f(id)} ${weight}`).toEqual([])
      }
    })
  }
})

const f = (id: string) => FONT_FACES[id as keyof typeof FONT_FACES].family

/** The code points a WOFF2 file maps to glyphs, read from its cmap table. */
function cmapOf(woff2: Buffer): Set<number> {
  const numTables = woff2.readUInt16BE(12)
  const compressedSize = woff2.readUInt32BE(20)
  let at = 48
  const base128 = () => {
    let value = 0
    for (;;) {
      const byte = woff2[at++]!
      value = value * 128 + (byte & 0x7f)
      if (!(byte & 0x80)) return value
    }
  }
  let offset = 0
  let cmap: { offset: number; length: number } | null = null
  for (let i = 0; i < numTables; i++) {
    const flags = woff2[at++]!
    const tag = flags & 0x3f
    if (tag === 0x3f) at += 4
    const version = flags >> 6
    const origLength = base128()
    const transformed = tag === 10 || tag === 11 ? version !== 3 : version !== 0
    const length = transformed ? base128() : origLength
    if (tag === 0) cmap = { offset, length }
    offset += length
  }
  if (!cmap) throw new Error("no cmap")
  const data = brotliDecompressSync(woff2.subarray(at, at + compressedSize))
  const table = data.subarray(cmap.offset, cmap.offset + cmap.length)
  const out = new Set<number>()
  const count = table.readUInt16BE(2)
  for (let i = 0; i < count; i++) {
    const platform = table.readUInt16BE(4 + i * 8)
    const sub = table.readUInt32BE(8 + i * 8)
    const format = table.readUInt16BE(sub)
    if (platform === 1) continue
    if (format === 4) {
      const segs = table.readUInt16BE(sub + 6) / 2
      const ends = sub + 14
      const starts = ends + segs * 2 + 2
      const deltas = starts + segs * 2
      const rangeOffsets = deltas + segs * 2
      for (let s = 0; s < segs; s++) {
        const end = table.readUInt16BE(ends + s * 2)
        const start = table.readUInt16BE(starts + s * 2)
        const delta = table.readInt16BE(deltas + s * 2)
        const rangeOffset = table.readUInt16BE(rangeOffsets + s * 2)
        for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
          const glyph =
            rangeOffset === 0
              ? (cp + delta) & 0xffff
              : table.readUInt16BE(rangeOffsets + s * 2 + rangeOffset + (cp - start) * 2)
          if (glyph !== 0) out.add(cp)
        }
      }
    } else if (format === 12) {
      const groups = table.readUInt32BE(sub + 12)
      for (let g = 0; g < groups; g++) {
        const start = table.readUInt32BE(sub + 16 + g * 12)
        const end = table.readUInt32BE(sub + 20 + g * 12)
        for (let cp = start; cp <= end; cp++) out.add(cp)
      }
    }
  }
  return out
}
