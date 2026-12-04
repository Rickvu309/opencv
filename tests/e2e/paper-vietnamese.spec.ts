import { type CDPSession, type Page, expect, test } from "@playwright/test"
import { caretIn, openNewCv, storedText } from "./paper-editor.ts"

/**
 * The G1a synthetic scripts from `spike/g1`, ported: scripts A to D typed into a Paper once
 * like Unikey (Backspace, then the replacement letter, never a composition) and once like a
 * composing input method (macOS Telex, Windows 11, phones). Real devices were waived on
 * 2026-12-03, so this is the main guard for the four Vietnamese input rules.
 */

const BASE = "Nguyễn Văn Tuấn, Đại học Bách khoa, thực tập sinh"
const EXPECT = {
  A: BASE,
  B: "Nguyễn Văn Tuần, Đại học Bách khoa, thực tập sinh",
  C: "đ\nd",
  D: "Nguyễn Văn Tuấn, Đại học Kinh tế, thực tập sinh",
} as const
const SHAPE = new Set(["̂", "̆", "̛"])
const SKILLS = ".paper-editable > .p-para[data-style=normal]"

type Op = { type: string } | { backspace: true }

/** How Unikey and EVKey type a word: each mark arrives as a Backspace and a retyped letter. */
function unikeyOps(target: string): Op[] {
  const ops: Op[] = []
  for (const ch of target) {
    if (ch === "đ" || ch === "Đ") {
      ops.push({ type: ch === "đ" ? "d" : "D" }, { backspace: true }, { type: ch })
      continue
    }
    const parts = ch.normalize("NFD")
    if (parts.length === 1) {
      ops.push({ type: ch })
      continue
    }
    const base = parts[0]!
    const marks = parts.slice(1).split("")
    const shape = marks.find((m) => SHAPE.has(m))
    const tone = marks.find((m) => !SHAPE.has(m))
    ops.push({ type: base })
    if (shape) ops.push({ backspace: true }, { type: (base + shape).normalize("NFC") })
    if (tone)
      ops.push({ backspace: true }, { type: (base + (shape ?? "") + tone).normalize("NFC") })
  }
  return ops
}

async function unikeyType(page: Page, text: string) {
  for (const op of unikeyOps(text)) {
    if ("backspace" in op) await page.keyboard.press("Backspace")
    else if (/^[\x20-\x7e]$/.test(op.type))
      await page.keyboard.press(op.type === " " ? "Space" : op.type)
    else await page.keyboard.insertText(op.type)
    await page.waitForTimeout(15)
  }
}

/** How a composing input method types a word: a live composition, then one commit. */
async function composeType(cdp: CDPSession, page: Page, text: string) {
  for (const word of text.split(/( )/)) {
    if (word === "") continue
    if (word === " ") {
      await cdp.send("Input.insertText", { text: " " })
      continue
    }
    let typed = ""
    for (const ch of word) {
      const base = ch === "đ" || ch === "Đ" ? ch : ch.normalize("NFD")[0]!
      for (const s of [typed + base, typed + ch]) {
        await cdp.send("Input.imeSetComposition", {
          text: s,
          selectionStart: s.length,
          selectionEnd: s.length,
        })
        await page.waitForTimeout(10)
      }
      typed += ch
    }
    await cdp.send("Input.insertText", { text: word })
    await page.waitForTimeout(15)
  }
}

const drivers = ["unikey", "composition"] as const

for (const driver of drivers) {
  for (const script of ["A", "B", "C", "D"] as const) {
    test(`script ${script} typed like ${driver} is stored exactly, in NFC`, async ({
      page,
      baseURL,
    }) => {
      const id = await openNewCv(page, baseURL!)
      const cdp = await page.context().newCDPSession(page)
      const type = (text: string) =>
        driver === "unikey" ? unikeyType(page, text) : composeType(cdp, page, text)

      await caretIn(page, SKILLS, 0)
      if (script === "A") await type(BASE)
      if (script === "B") {
        await page.keyboard.insertText(BASE)
        await caretIn(page, SKILLS, BASE.indexOf("Tuấ") + 3)
        await page.keyboard.press("Backspace")
        await type("ầ")
      }
      if (script === "C") {
        await type("đ")
        await page.keyboard.press("Enter")
        await page.keyboard.press("d")
      }
      if (script === "D") {
        await page.keyboard.insertText(BASE)
        await caretIn(page, SKILLS, BASE.indexOf("Bách khoa"), "Bách khoa".length)
        await type("Kinh tế")
      }

      const skills = async () => {
        const text = await storedText(page.request, id)
        return text.slice(text.indexOf("Skills\n") + "Skills\n".length)
      }
      await expect.poll(skills, { timeout: 8000 }).toBe(EXPECT[script])
      const stored = await skills()
      expect(stored).toBe(stored.normalize("NFC"))
      expect(stored).not.toContain(" ")

      // The sheet shows what the server holds.
      await expect(page.locator(SKILLS).first()).toHaveText(EXPECT[script].split("\n")[0]!)
    })
  }
}

test("one Ctrl+Z takes back one word", async ({ page, baseURL }) => {
  await openNewCv(page, baseURL!)
  await caretIn(page, SKILLS, 0)
  await unikeyType(page, "Đại học Bách khoa")
  await page.waitForTimeout(300)
  await page.keyboard.press("ControlOrMeta+z")
  await expect(page.locator(SKILLS)).toHaveText("Đại học Bách")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(page.locator(SKILLS)).toHaveText("Đại học")
})
