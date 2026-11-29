import { SCRIPT_BASE, SCRIPT_IDS } from './shared/sample.js'

const GATE_ROWS = new Set(['1', '2', '4', '5', '7', '8'])
const TICKS = ['off', 'other', 'same']

export const SCRIPTS = {
  A: {
    block: SCRIPT_IDS.A,
    title: 'A. Type the whole line',
    expected: SCRIPT_BASE,
    telex: 'Nguyeenx Vawn Tuaans, Ddaij hojc Bachs khoa, thuwcj taapj sinh',
    vni: 'Nguye64n Va8n Tua61n, D9a5i ho5c Ba1ch khoa, thu75c ta65p sinh',
    how: 'Tap "Go to A", then type the line with your input method. Do not retype if a letter looks wrong.',
  },
  B: {
    block: SCRIPT_IDS.B,
    title: 'B. Change a tone inside a word',
    expected: 'Nguyễn Văn Tuần, Đại học Bách khoa, thực tập sinh',
    telex: 'aaf',
    vni: 'a62',
    how: 'Tap "Caret after Tuấ". Press Backspace once, then type the keys shown.',
    prep: (a) => a.caretAfter(SCRIPT_IDS.B, 'Tuấ'),
    prepLabel: 'Caret after Tuấ',
  },
  C: {
    block: SCRIPT_IDS.C,
    title: 'C. dd, Enter, d',
    expected: 'đ|d',
    telex: 'dd  Enter  d',
    vni: 'd9  Enter  d',
    how: 'Tap "Go to C". Type dd, press Enter, type d. Block C must read đ and the block after it must read d.',
  },
  D: {
    block: SCRIPT_IDS.D,
    title: 'D. Type over a selection',
    expected: 'Nguyễn Văn Tuấn, Đại học Kinh tế, thực tập sinh',
    telex: 'Kinh tees',
    vni: 'Kinh te61',
    how: 'Tap "Select Bách khoa". The selection is set for you. Type the keys shown over it.',
    prep: (a) => a.selectText(SCRIPT_IDS.D, 'Bách khoa'),
    prepLabel: 'Select Bách khoa',
  },
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const cp = (s) => [...s].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ')

export function mountPanel({ adapter, probe, state, config, hold, setTick, versions }) {
  const el = document.querySelector('#panel')
  const form = { row: '', ime: '', device: '', candidate: '', notes: '' }
  let lastRender = 0
  let timer = null

  const stored = () => (adapter.kind === 'editor' ? adapter.serverBlocks() : adapter.blocks())
  const storedAfter = (id) => {
    const b = stored()
    const i = b.findIndex((x) => x.id === id)
    return i >= 0 ? b[i + 1] ?? null : null
  }
  function evalScript(key) {
    const spec = SCRIPTS[key]
    const blk = stored().find((b) => b.id === spec.block)
    let actual = blk?.text ?? ''
    if (key === 'C') actual = `${actual}|${(adapter.kind === 'editor' ? storedAfter(spec.block) : adapter.blockAfter(spec.block))?.text ?? ''}`
    const nfc = actual === actual.normalize('NFC')
    return { key, expected: spec.expected, actual, match: actual === spec.expected, nfc, nbsp: (actual.match(/ /g) ?? []).length }
  }

  function docStats() {
    const blocks = stored()
    const all = blocks.map((b) => b.raw ?? b.text).join('\n')
    return { nfc: all === all.normalize('NFC'), nbsp: (all.match(/ /g) ?? []).length, blocks: blocks.length }
  }

  function currentUndo() {
    return state.undos[state.undos.length - 1] ?? null
  }

  function verdict() {
    const need = []
    for (const k of Object.keys(SCRIPTS)) for (const t of TICKS) need.push(`${k}:${t}`)
    const have = new Map(state.records.map((r) => [`${r.script}:${r.tick}`, r]))
    const missing = need.filter((n) => !have.has(n))
    const bad = []
    for (const r of have.values()) {
      if (!r.match) bad.push(`${r.script}:${r.tick} text`)
      if (!r.nfc) bad.push(`${r.script}:${r.tick} nfc`)
      if (r.nbsp) bad.push(`${r.script}:${r.tick} nbsp`)
      if (r.jumpsDuring > 0) bad.push(`${r.script}:${r.tick} caret jump`)
    }
    const undos = state.undos
    const undoOk = undos.some((u) => u.oneWord) && undos.every((u) => u.coachMarksAfter >= u.coachMarksBefore)
    if (!undos.length) missing.push('undo test')
    else if (!undoOk) bad.push('undo not one word or lost a Coach mark')
    if (form.candidate === 'fail') bad.push('candidate window')
    if (form.candidate === '') missing.push('candidate window answer')
    const result = bad.length ? 'fail' : missing.length ? 'incomplete' : 'pass'
    return { result, missing, bad }
  }

  function results() {
    const ds = docStats()
    return {
      spike: 'g1',
      builtAt: versions.builtAt,
      bundle: new URL(import.meta.url).pathname.split('/').pop(),
      pins: versions.pins,
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      dpr: devicePixelRatio,
      viewport: [innerWidth, innerHeight],
      zoom: document.querySelector('#sheetWrap').style.zoom || '1',
      mode: config.mode,
      tickNow: state.tick,
      tickMs: config.tickMs,
      row: form.row,
      gateRow: GATE_ROWS.has(form.row),
      inputMethod: form.ime,
      deviceAndBrowser: form.device,
      candidateWindowAtCaret: form.candidate,
      notes: form.notes,
      verdict: verdict(),
      scripts: state.records,
      scriptsNow: Object.keys(SCRIPTS).map(evalScript),
      stored: { nfc: ds.nfc, nbsp: ds.nbsp, blockCount: ds.blocks, versions: adapter.versions() },
      caretJumps: { count: state.jumps.count, events: state.jumps.events.slice(-20) },
      remote: { landed: state.remote.landed, byReason: state.remote.byReason, maxHoldMs: state.remote.maxHoldMs, holds: state.remote.holds.slice(-50) },
      nfcFold: state.nfc,
      undoTests: state.undos.slice(-20),
      probe: { mode: config.mode, ...probe.summary(), lastSamples: probe.samples.slice(-300).map((v) => Math.round(v * 10) / 10) },
      storedText: stored().map((b) => ({ id: b.id, text: b.raw ?? b.text, nfc: (b.raw ?? b.text) === (b.raw ?? b.text).normalize('NFC') })),
    }
  }

  const card = (inner, cls = '') => `<section class="card ${cls}">${inner}</section>`

  function render() {
    lastRender = performance.now()
    const p = probe.summary()
    const ds = docStats()
    const v = verdict()
    const u = currentUndo()
    const undoTxt = u
      ? `${u.changes.map((c) => `block ${esc(c.block)}: removed «${esc(c.removed)}»${c.added ? `, added «${esc(c.added)}»` : ''}`).join('; ') || 'nothing changed'} | ${u.removedWords} word(s) | ${u.oneWord ? 'ONE WORD' : 'NOT one word'} | Coach marks ${u.coachMarksBefore} to ${u.coachMarksAfter}`
      : 'No undo yet. Press Ctrl+Z in the sheet, or tap Undo once.'
    const modeLink = (m) => `?mode=${m}&tick=${state.tick}&zoom=${config.fit ? 'fit' : '100'}`
    const scriptCards = Object.entries(SCRIPTS)
      .map(([k, s]) => {
        const e = evalScript(k)
        const done = TICKS.map((t) => {
          const r = state.records.find((x) => x.script === k && x.tick === t)
          return `<span class="${r ? (r.match && r.nfc && !r.nbsp && !r.jumpsDuring ? 'ok' : 'bad') : 'muted'}">${t}${r ? (r.match ? ' ✓' : ' ✗') : ' -'}</span>`
        }).join(' ')
        const rec = `<button data-rec="${k}" class="primary">Record ${k} (remote: ${state.tick})</button> <small>${done}</small>`
        return card(
          `<h3>${esc(s.title)}</h3>
           <p class="how">${esc(s.how)}</p>
           <p class="keys"><b>Telex</b> <code>${esc(s.telex)}</code><br><b>VNI</b> <code>${esc(s.vni)}</code></p>
           <div class="btns"><button data-reset>Reset scripts</button><button data-go="${k}">${s.prep ? esc(s.prepLabel) : `Go to ${k}`}</button></div>
           <p class="cmp ${e.match ? 'ok' : ''}">expected <code>${esc(e.expected)}</code><br>stored <code>${esc(e.actual)}</code> ${e.match ? '✓ exact' : '✗ differs'} ${e.nfc ? '' : '✗ not NFC'}</p>
           <div class="btns">${rec}</div>`,
        )
      })
      .join('')
    el.innerHTML = `
      ${card(`<div class="grid">
        <div><small>Caret jumps</small><b class="${state.jumps.count ? 'bad' : 'ok'}">${state.jumps.count}</b></div>
        <div><small>Remote steps landed</small><b>${state.remote.landed}</b></div>
        <div><small>Held (composition / Backspace)</small><b>${state.remote.byReason.composition} / ${state.remote.byReason.backspace}</b></div>
        <div><small>Longest hold</small><b>${state.remote.maxHoldMs} ms</b></div>
        <div><small>Stored text is NFC</small><b class="${ds.nfc ? 'ok' : 'bad'}">${ds.nfc ? 'yes' : 'NO'}</b></div>
        <div><small>Stray U+00A0 stored</small><b class="${ds.nbsp ? 'bad' : 'ok'}">${ds.nbsp}</b></div>
        <div><small>Folded to NFC / NBSP</small><b>${state.nfc.fixes} / ${state.nfc.nbspFixes}</b></div>
        <div><small>Versions client / server</small><b>${(() => { const x = adapter.versions(); return x ? `${x.client} / ${x.server}` : 'n/a' })()}</b></div>
        <div><small>Keystrokes timed</small><b>${p.n}</b></div>
        <div><small>Keydown to next frame p50</small><b>${p.p50 ?? '-'} ms</b></div>
        <div><small>p95</small><b>${p.p95 ?? '-'} ms</b></div>
        <div><small>max</small><b>${p.max ?? '-'} ms</b></div>
      </div>
      <p class="muted">Mode <b>${config.mode}</b>. Probe sources: keydown ${p.sources.keydown}, beforeinput ${p.sources.beforeinput}.</p>
      <div class="btns"><button id="probeReset">Reset probe</button><button id="jumpReset">Reset jump counter</button></div>`)}
      ${card(`<h3>Setup</h3>
        <p><a href="${modeLink('editor')}" class="${config.mode === 'editor' ? 'on' : ''}">Editor</a> <a href="${modeLink('bare')}" class="${config.mode === 'bare' ? 'on' : ''}">Bare contenteditable</a> (reloads, resets this panel; copy first)</p>
        <p>Remote step every ${config.tickMs / 1000} s: ${TICKS.map((t) => `<button data-tick="${t}" class="${state.tick === t ? 'on' : ''}" ${adapter.kind === 'bare' ? 'disabled' : ''}>${t}</button>`).join('')}</p>
        <p>Sheet zoom <a href="?mode=${config.mode}&tick=${state.tick}&zoom=${config.fit ? '100' : 'fit'}">${config.fit ? 'fit to screen (tap for 100%)' : '100% (tap for fit)'}</a></p>`)}
      ${scriptCards}
      ${card(`<h3>Ctrl+Z test</h3><p>Press Ctrl+Z (or Cmd+Z) in the sheet after typing. On a phone tap the button.</p>
        <div class="btns"><button id="undoOnce">Undo once</button></div><p class="${u && !u.oneWord ? 'bad' : ''}">${undoTxt}</p>
        <p class="muted">Undo tests so far: ${state.undos.length}. One-word passes: ${state.undos.filter((x) => x.oneWord).length}.</p>`)}
      ${adapter.coach ? card(`<h3>Coach change (server written)</h3><p>The pending change in the Experience bullet is a Coach edit: "three" struck, "3" underlined.</p>
        <div class="btns"><button id="coachKeep">Keep</button><button id="coachUndo">Undo change</button><button id="coachNew">Propose again</button></div>
        <p class="muted">Pending changes on the server: ${adapter.coach.pending().length}</p>`) : ''}
      ${card(`<h3>Record this row</h3>
        <label>Row <select id="fRow"><option value="">choose</option>${['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map((r) => `<option ${form.row === r ? 'selected' : ''} value="${r}">${r}${GATE_ROWS.has(r) ? ' (gate)' : ''}</option>`).join('')}</select></label>
        <label>Input method <input id="fIme" value="${esc(form.ime)}" placeholder="e.g. Unikey 4.6 Telex, tổ hợp"></label>
        <label>Device and browser <input id="fDevice" value="${esc(form.device)}" placeholder="e.g. Windows 11 laptop, Chrome 142"></label>
        <label>Candidate window sat at the caret <select id="fCand">${['', 'pass', 'fail', 'n/a'].map((c) => `<option ${form.candidate === c ? 'selected' : ''} value="${c}">${c || 'choose'}</option>`).join('')}</select></label>
        <label>Notes <textarea id="fNotes" rows="2">${esc(form.notes)}</textarea></label>
        <p class="verdict ${v.result}">Verdict: <b>${v.result}</b>${v.bad.length ? `<br>Failed: ${esc(v.bad.join('; '))}` : ''}${v.missing.length ? `<br>Missing: ${esc(v.missing.join('; '))}` : ''}</p>
        <div class="btns"><button id="copy" class="primary">Copy results</button></div><p id="copyMsg" class="muted"></p>
        <textarea id="json" readonly rows="6"></textarea>`)}
      <details class="card"><summary>All stored blocks (${ds.blocks})</summary><ol class="blocks">${stored()
        .map((b) => `<li class="${(b.raw ?? b.text) === (b.raw ?? b.text).normalize('NFC') ? '' : 'bad'}"><code>${esc(b.id ?? '-')}</code> ${esc(b.raw ?? b.text)}</li>`)
        .join('')}</ol></details>`
    wire()
    el.querySelector('#json').value = JSON.stringify(results(), null, 1)
  }

  function wire() {
    const q = (s) => el.querySelector(s)
    for (const b of el.querySelectorAll('[data-go]')) {
      b.onclick = () => {
        const k = b.dataset.go
        const s = SCRIPTS[k]
        state.jumpsSinceMark = 0
        if (s.prep) s.prep(adapter)
        else adapter.focusBlock(s.block, 'end')
      }
    }
    for (const b of el.querySelectorAll('[data-reset]')) {
      b.onclick = () => {
        adapter.resetScripts()
        state.jumpsSinceMark = 0
        render()
      }
    }
    for (const b of el.querySelectorAll('[data-rec]')) {
      b.onclick = () => {
        const k = b.dataset.rec
        const t = state.tick
        const e = evalScript(k)
        const u = currentUndo()
        const rec = { script: k, tick: t, at: new Date().toISOString(), expected: e.expected, actual: e.actual, match: e.match, nfc: e.nfc, nbsp: e.nbsp, jumpsDuring: state.jumpsSinceMark, lastUndoOneWord: u?.oneWord ?? null, synced: adapter.versions() ? adapter.versions().client === adapter.versions().server : null }
        state.records = state.records.filter((r) => !(r.script === k && r.tick === t))
        state.records.push(rec)
        render()
      }
    }
    for (const b of el.querySelectorAll('[data-tick]')) {
      b.onclick = () => {
        setTick(b.dataset.tick)
        render()
      }
    }
    q('#probeReset').onclick = () => probe.reset()
    q('#jumpReset').onclick = () => {
      state.jumps = { count: 0, events: [] }
      state.jumpsSinceMark = 0
      render()
    }
    q('#undoOnce').onclick = () => {
      adapter.root.focus()
      adapter.undoOnce()
    }
    if (adapter.coach) {
      q('#coachKeep').onclick = () => (adapter.coach.keep(), render())
      q('#coachUndo').onclick = () => (adapter.coach.undo(), render())
      q('#coachNew').onclick = () => (adapter.coach.propose(), render())
    }
    q('#fRow').onchange = (e) => ((form.row = e.target.value), render())
    q('#fIme').oninput = (e) => (form.ime = e.target.value)
    q('#fDevice').oninput = (e) => (form.device = e.target.value)
    q('#fCand').onchange = (e) => ((form.candidate = e.target.value), render())
    q('#fNotes').oninput = (e) => (form.notes = e.target.value)
    q('#copy').onclick = async () => {
      const text = JSON.stringify(results(), null, 1)
      let ok = false
      try {
        await navigator.clipboard.writeText(text)
        ok = true
      } catch {
        const ta = q('#json')
        ta.value = text
        ta.select()
        try {
          ok = document.execCommand('copy')
        } catch {
          ok = false
        }
      }
      q('#copyMsg').textContent = ok ? `Copied ${text.length} characters.` : 'Copy was blocked. Long-press the box below, select all, copy.'
    }
  }

  function refresh() {
    if (timer) return
    const wait = Math.max(0, 600 - (performance.now() - lastRender))
    timer = setTimeout(() => {
      timer = null
      if (performance.now() - state.lastInputAt < 400) return refresh()
      if (el.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return
      render()
    }, wait + 50)
  }

  render()
  setInterval(refresh, 1000)
  return { refresh, render, results, verdict, evalScript }
}
