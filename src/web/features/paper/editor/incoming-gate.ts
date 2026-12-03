/**
 * Vietnamese input rule 1: nothing writes the DOM, the selection or a value while a
 * composition is live, or within one frame of a Backspace. Unikey, EVKey and OpenKey never
 * compose; they send Backspaces and retype, so the Backspace frame is their guard.
 *
 * Every incoming step, step confirmation, NFC fold and placeholder refresh runs through
 * `run`. While held, work queues in order, because collab steps must apply in order.
 */
export class IncomingGate {
  private backspaceFrame = false
  private readonly queue: (() => void)[] = []
  private readonly released = new Set<() => void>()

  private readonly composing: () => boolean
  private readonly nextFrame: (fn: () => void) => void

  constructor(
    composing: () => boolean,
    nextFrame: (fn: () => void) => void = (fn) => requestAnimationFrame(fn),
  ) {
    this.composing = composing
    this.nextFrame = nextFrame
  }

  get held(): boolean {
    return this.backspaceFrame || this.composing()
  }

  run(work: () => void): void {
    if (this.held) this.queue.push(work)
    else work()
  }

  /** Called on every Backspace keydown. The hold ends at the next animation frame. */
  backspace(): void {
    this.backspaceFrame = true
    this.nextFrame(() => {
      this.backspaceFrame = false
      this.flush()
    })
  }

  /** Called after compositionend, once the view has read the composed text. */
  compositionEnded(): void {
    this.flush()
  }

  /** Called after the queue drains, for work that depends on the hold, like placeholders. */
  onRelease(fn: () => void): () => void {
    this.released.add(fn)
    return () => this.released.delete(fn)
  }

  private flush(): void {
    if (this.held) return
    while (!this.held && this.queue.length > 0) this.queue.shift()!()
    if (!this.held) for (const fn of this.released) fn()
  }
}
