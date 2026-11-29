import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { chromium } from 'playwright'
import { serveDist } from './serve.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const OUT = join(here, '..', 'out')
mkdirSync(OUT, { recursive: true })

const BASE = 'Nguyễn Văn Tuấn, Đại học Bách khoa, thực tập sinh'
const EXPECT = {
  A: BASE,
  B: 'Nguyễn Văn Tuần, Đại học Bách khoa, thực tập sinh',
  C: 'đ|d',
  D: 'Nguyễn Văn Tuấn, Đại học Kinh tế, thực tập sinh',
}
const SHAPE = new Set(['̂', '̆', '̛'])

function unikeyOps(target) {
  const ops = []
  for (const ch of target) {
    if (ch === 'đ' || ch === 'Đ') {
      ops.push({ type: ch === 'đ' ? 'd' : 'D' }, { bs: true }, { type: ch })
      continue
    }
    const d = ch.normalize('NFD')
    if (d.length === 1) {
      ops.push({ type: ch })
      continue
    }
    const base = d[0]
    const marks = [...d.slice(1)]
    const shape = marks.find((m) => SHAPE.has(m))
    const tone = marks.find((m) => !SHAPE.has(m))
    ops.push({ type: base })
    let cur = base
    if (shape) {
      cur = (base + shape).normalize('NFC')
      ops.push({ bs: true }, { type: cur })
    }
    if (tone) {
      cur = (base + (shape ?? '') + tone).normalize('NFC')
      ops.push({ bs: true }, { type: cur })
    }
  }
  return ops
}

async function runOps(page, ops, gap = 22) {
  for (const op of ops) {
    if (op.bs) await page.keyboard.press('Backspace')
    else if (op.type === '\n') await page.keyboard.press('Enter')
    else if (/^[\x20-\x7e]$/.test(op.type)) await page.keyboard.press(op.type === ' ' ? 'Space' : op.type)
    else await page.keyboard.insertText(op.type)
    if (!op.bs) await page.waitForTimeout(gap)
  }
}

async function compositionType(cdp, page, text, gap = 28) {
  const words = text.split(/( )/)
  for (const w of words) {
    if (w === ' ') {
      await cdp.send('Input.insertText', { text: ' ' })
      await page.waitForTimeout(gap)
      continue
    }
    const steps = []
    let cur = ''
    for (const ch of w) {
      const base = ch === 'đ' || ch === 'Đ' ? ch : ch.normalize('NFD')[0]
      steps.push(cur + base)
      cur += ch
      steps.push(cur)
    }
    for (const s of steps) {
      await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length })
      await page.waitForTimeout(gap)
    }
    await cdp.send('Input.insertText', { text: w })
    await page.waitForTimeout(gap)
  }
}

const read = (page, key) =>
  page.evaluate((k) => {
    const s = window.__spike
    const r = s.panel.evalScript(k)
    return { ...r, jumps: s.state.jumpsSinceMark }
  }, key)

async function script(page, cdp, driver, key, tick) {
  await page.evaluate(() => {
    window.__spike.state.jumpsSinceMark = 0
  })
  const go = (fn, ...a) => page.evaluate(([f, args]) => window.__spike.adapter[f](...args), [fn, a])
  const type = driver === 'unikey' ? (t) => runOps(page, unikeyOps(t)) : (t) => compositionType(cdp, page, t)
  if (key === 'A') {
    await go('focusBlock', 'scr-a')
    await type(BASE)
  } else if (key === 'B') {
    await go('caretAfter', 'scr-b', 'Tuấ')
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(40)
    if (driver === 'unikey') await runOps(page, unikeyOps('ầ'))
    else await compositionType(cdp, page, 'ầ')
  } else if (key === 'C') {
    await go('focusBlock', 'scr-c')
    if (driver === 'unikey') await runOps(page, unikeyOps('đ'))
    else await compositionType(cdp, page, 'đ')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(60)
    await page.keyboard.press('d')
  } else {
    await go('selectText', 'scr-d', 'Bách khoa')
    await type('Kinh tế')
  }
  await page.waitForTimeout(tick === 'off' ? 900 : 1100)
  const r = await read(page, key)
  const hold = await page.evaluate(() => ({ ...window.__spike.state.remote.byReason, landed: window.__spike.state.remote.landed }))
  return { key, tick, driver, expected: EXPECT[key], actual: r.actual, match: r.actual === EXPECT[key], nfc: r.nfc, nbsp: r.nbsp, caretJumps: r.jumps, hold }
}

async function backspaceHoldTest(page) {
  return page.evaluate(async () => {
    const a = window.__spike.adapter
    const target = a.blocks()[0].id
    a.focusBlock('scr-a')
    a.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }))
    a.authority.tick(target)
    const appliedInFrame = a.client.pull()
    const heldNow = window.__spike.hold.active
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const v = a.versions()
    const caughtUpAfterFrame = v.client === v.server
    a.authority.tick(target)
    a.client.pull()
    return { heldNow, appliedInFrame, caughtUpAfterFrame }
  })
}

async function undoWalk(page, cdp, driver, tick) {
  await page.evaluate(() => {
    window.__spike.state.undos.length = 0
  })
  await page.evaluate(() => window.__spike.adapter.focusBlock('scr-a'))
  if (driver === 'unikey') await runOps(page, unikeyOps(BASE))
  else await compositionType(cdp, page, BASE)
  await page.waitForTimeout(600)
  const out = []
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForTimeout(120)
    out.push({ driver, tick, ...(await page.evaluate(() => window.__spike.state.undos[window.__spike.state.undos.length - 1] ?? null)) })
  }
  return out
}

async function boundaryChecks(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 } })
  const page = await ctx.newPage()
  await page.goto(`${url}?tick=off&zoom=100`)
  await page.waitForSelector('html[data-ready="1"]')
  const out = {}
  await page.evaluate(() => window.__spike.adapter.focusBlock('scr-a'))
  await page.keyboard.insertText('Nguyễn Tuấn'.normalize('NFD') + '\u00a0' + 'ok')
  await page.waitForTimeout(1200)
  out.nfdAndNbspTyped = await page.evaluate(() => {
    const s = window.__spike
    const stored = s.adapter.serverBlocks().find((b) => b.id === 'scr-a').raw
    const v = s.adapter.versions()
    return { stored, storedIsNfc: stored === stored.normalize('NFC'), hasNbsp: stored.includes('\u00a0'), folded: s.state.nfc, synced: v.client === v.server }
  })
  await page.evaluate(() => window.__spike.adapter.focusBlock('scr-c'))
  await page.evaluate(() => {
    const dt = new DataTransfer()
    const nfd = 'Đại học Bách khoa'.normalize('NFD')
    const li = window.__spike.adapter.view.state.doc.toJSON()
    void li
    dt.setData('text/html', '<p data-node="paragraph" data-id="scr-b">' + nfd + '</p><p data-node="paragraph" data-id="scr-b">second</p>')
    dt.setData('text/plain', nfd)
    window.__spike.adapter.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(1200)
  out.pasteNfdAndDuplicateIds = await page.evaluate(() => {
    const s = window.__spike
    const blocks = s.adapter.serverBlocks()
    const ids = blocks.map((b) => b.id)
    const all = blocks.map((b) => b.raw).join('\n')
    const v = s.adapter.versions()
    return { ids: ids.length, uniqueIds: new Set(ids).size, allNfc: all === all.normalize('NFC'), missingIds: ids.filter((i) => !i).length, synced: v.client === v.server, tail: blocks.slice(-6).map((b) => [b.id.slice(0, 6), b.raw]) }
  })
  await page.keyboard.press('Enter')
  await page.keyboard.type('z')
  await page.waitForTimeout(800)
  out.enterSplitIds = await page.evaluate(() => {
    const ids = window.__spike.adapter.blocks().map((b) => b.id)
    return { ids: ids.length, uniqueIds: new Set(ids).size, missingIds: ids.filter((i) => !i).length }
  })
  await ctx.close()
  return out
}

const { server, url } = await serveDist()
const browser = await chromium.launch()
const results = { label: 'PROXY: Playwright synthetic input. Does not count for G1a.', chromium: browser.version(), runs: [], undo: [], summary: {} }
results.boundary = await boundaryChecks(browser, url)
for (const driver of ['unikey', 'composition']) {
  for (const tick of ['off', 'other', 'same']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`${url}?tick=${tick}&tickMs=250&zoom=100`)
    await page.waitForSelector('html[data-ready="1"]')
    const cdp = await ctx.newCDPSession(page)
    for (const key of ['A', 'B', 'C', 'D']) results.runs.push({ ...(await script(page, cdp, driver, key, tick)), errors: errors.slice() })
    if (driver === 'unikey' && tick === 'off') results.backspaceHold = await backspaceHoldTest(page)
    results.runs.push({ driver, tick, final: await page.evaluate(() => ({ stats: window.__spike.panel.results().stored, remote: window.__spike.state.remote, jumps: window.__spike.state.jumps.count, nfcFold: window.__spike.state.nfc, versions: window.__spike.adapter.versions() })) })
    await ctx.close()
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 1100 } })
    const page2 = await ctx2.newPage()
    await page2.goto(`${url}?tick=${tick}&tickMs=250&zoom=100`)
    await page2.waitForSelector('html[data-ready="1"]')
    const cdp2 = await ctx2.newCDPSession(page2)
    results.undo.push(...(await undoWalk(page2, cdp2, driver, tick)))
    await ctx2.close()
  }
}
await browser.close()
server.close()

const scored = results.runs.filter((r) => r.key)
results.summary = {
  scripts: scored.length,
  exactText: scored.filter((r) => r.match).length,
  nfc: scored.filter((r) => r.nfc).length,
  caretJumpsTotal: scored.reduce((n, r) => n + r.caretJumps, 0),
  remoteStepsLandedWhileTyping: Math.max(...results.runs.filter((r) => r.final).map((r) => r.final.remote.landed)),
  heldByComposition: results.runs.filter((r) => r.final).reduce((n, r) => n + r.final.remote.byReason.composition, 0),
  heldByBackspace: results.runs.filter((r) => r.final).reduce((n, r) => n + r.final.remote.byReason.backspace, 0),
  backspaceHold: results.backspaceHold,
  boundary: results.boundary,
  undoChecks: results.undo.length,
  undoRemovedOneWord: results.undo.filter((u) => u.oneWord).length,
  failures: scored.filter((r) => !r.match).map((r) => ({ driver: r.driver, tick: r.tick, key: r.key, expected: r.expected, actual: r.actual })),
}
writeFileSync(join(OUT, 'g1a-proxy.json'), JSON.stringify(results, null, 2))
console.log(JSON.stringify(results.summary, null, 2))
