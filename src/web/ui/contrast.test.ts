import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"

const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8")
const tokens = new Map(
  [...css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [
    m[1] as string,
    (m[2] as string).toLowerCase(),
  ]),
)

const TEXT_SURFACES = ["surface", "panel", "card", "editor", "chip", "field", "pressed", "sidebar"]

// Smallest size each text token is drawn at, in px, and whether that size is bold.
const SMALLEST: Record<string, { px: number; bold: boolean }> = {
  ink: { px: 11, bold: false },
  "ink-body": { px: 12, bold: false },
  "ink-secondary": { px: 11, bold: false },
  "ink-meta": { px: 11, bold: false },
  "ink-muted": { px: 11, bold: false },
  "stage-maybe": { px: 11, bold: true },
  "stage-applied": { px: 11, bold: true },
  "stage-interview": { px: 11, bold: true },
  "stage-offer": { px: 11, bold: true },
  "stage-neutral": { px: 8, bold: true },
  urgent: { px: 8, bold: true },
  error: { px: 13, bold: false },
  inserted: { px: 12, bold: false },
}

// Pairs drawn off the text surfaces: dark buttons, the accent pill, stage tints, stamps, selected rows.
const PAIRS: Array<[text: string, surface: string, px: number, bold: boolean]> = [
  ["ink-on-dark", "action", 12, false],
  ["ink-on-dark", "ink", 13, false],
  ["ink-on-dark", "stage-offer", 12, true],
  ["action", "accent-from", 13, false],
  ["action", "accent-via", 13, false],
  ["action", "accent-to", 13, false],
  ["stage-applied", "stage-applied-tint", 11, true],
  ["stage-interview", "stage-interview-tint", 11, true],
  ["stage-offer", "stage-offer-tint", 11, true],
  ["stage-neutral", "stage-neutral-tint", 11, true],
  ["ink", "selected", 13, false],
  ["ink-secondary", "selected", 13, false],
  ["brand-ink", "brand-tint", 11, true],
]

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number)
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

// WCAG 2.2 large text is 24 px, or 18.66 px bold; it needs 3:1. Everything else needs 4.5:1.
function required(px: number, bold: boolean): number {
  return px >= 24 || (bold && px >= 18.66) ? 3 : 4.5
}

function hex(name: string): string {
  const value = tokens.get(name)
  if (!value) throw new Error(`theme.css has no --color-${name}`)
  return value
}

describe("theme contrast", () => {
  test("every text token has a smallest drawn size", () => {
    const textTokens = [...tokens.keys()].filter(
      (name) =>
        (name.startsWith("ink") && name !== "ink-on-dark") ||
        /^stage-[a-z]+$/.test(name) ||
        ["urgent", "error", "inserted"].includes(name),
    )
    expect(textTokens.sort()).toEqual(Object.keys(SMALLEST).sort())
  })

  for (const [text, { px, bold }] of Object.entries(SMALLEST)) {
    for (const surface of TEXT_SURFACES) {
      test(`${text} on ${surface} at ${px}px`, () => {
        expect(contrast(hex(text), hex(surface))).toBeGreaterThanOrEqual(required(px, bold))
      })
    }
  }

  // Strokes that carry meaning on their own (stamp rings and the Closed tag) need 3:1 (WCAG 1.4.11).
  for (const stroke of ["urgent-line", "stamp-line"]) {
    test(`${stroke} on card as a stroke`, () => {
      expect(contrast(hex(stroke), hex("card"))).toBeGreaterThanOrEqual(3)
    })
  }

  for (const [text, surface, px, bold] of PAIRS) {
    test(`${text} on ${surface} at ${px}px`, () => {
      expect(contrast(hex(text), hex(surface))).toBeGreaterThanOrEqual(required(px, bold))
    })
  }
})
