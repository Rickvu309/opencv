const IGNORED = new Set([
  'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'Home', 'End', 'PageUp', 'PageDown', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
])

export const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null)

export function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b)
  const round = (v) => (v === null ? null : Math.round(v * 100) / 100)
  return {
    n: sorted.length,
    p50: round(percentile(sorted, 0.5)),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1] ?? null),
    mean: round(sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : null),
  }
}

export class KeystrokeProbe {
  constructor(root, { onSample = () => {}, cap = 5000 } = {}) {
    this.root = root
    this.samples = []
    this.sources = { keydown: 0, beforeinput: 0 }
    this.cap = cap
    this.onSample = onSample
    this.lastKeydown = -Infinity
    this.channel = new MessageChannel()
    this.pending = []
    this.channel.port1.onmessage = () => this.finish()
    root.addEventListener('keydown', (e) => this.onKey(e), true)
    root.addEventListener('beforeinput', (e) => this.onBeforeInput(e), true)
  }

  onKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || IGNORED.has(e.key)) return
    this.lastKeydown = e.timeStamp
    this.begin(e.timeStamp, 'keydown')
  }

  onBeforeInput(e) {
    if (!/^(insert|delete)/.test(e.inputType) || e.inputType === 'insertFromPaste') return
    if (e.timeStamp - this.lastKeydown < 50) return
    this.begin(e.timeStamp, 'beforeinput')
  }

  begin(t0, src) {
    this.pending.push({ t0, src })
    if (this.pending.length === 1) {
      requestAnimationFrame(() => this.channel.port2.postMessage(0))
    }
  }

  finish() {
    const end = performance.now()
    const batch = this.pending
    this.pending = []
    for (const { t0, src } of batch) {
      if (this.samples.length >= this.cap) this.samples.shift()
      this.samples.push(Math.max(0, end - t0))
      this.sources[src]++
    }
    this.onSample(this.summary())
  }

  reset() {
    this.samples = []
    this.sources = { keydown: 0, beforeinput: 0 }
    this.onSample(this.summary())
  }

  summary() {
    return { ...summarize(this.samples), sources: { ...this.sources } }
  }
}
