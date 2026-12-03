import type { Node, Schema } from "@tiptap/pm/model"
import type { EditorState, Transaction } from "@tiptap/pm/state"
import { Step } from "@tiptap/pm/transform"
import { getVersion, receiveTransaction, sendableSteps } from "prosemirror-collab"
import type { PaperDocJson } from "../../../../domain/paper/json.ts"
import { MAX_STEPS_PER_BATCH, MAX_STEP_BATCH_BYTES } from "../../../../domain/paper/step-limits.ts"
import type { IncomingGate } from "./incoming-gate.ts"
import { docIsNfc, foldToNfc } from "./nfc.ts"
import type { PendingStore } from "./pending-store.ts"

export type StoredStep = {
  readonly version: number
  readonly clientId: string
  readonly seq: number
  readonly step: unknown
}

export type StepBatch = {
  readonly version: number
  readonly clientId: string
  readonly steps: readonly { readonly seq: number; readonly step: unknown }[]
  readonly doc?: PaperDocJson
}

/** The step log's answers, as `src/server/paper/steps.ts` sends them. */
export type AppendAnswer =
  | { readonly status: "accepted"; readonly version: number }
  | { readonly status: "behind"; readonly version: number; readonly steps: StoredStep[] }
  | { readonly status: "gap"; readonly version: number; readonly recovered: boolean }
  | { readonly status: "refused"; readonly version: number; readonly code: string }
  /** The route's 409 `seq_reused`: some of the batch's seqs are held under other steps. */
  | { readonly status: "seq_reused" }
  /** The route's 400 or 413: the batch itself is malformed or too large, so a resend fails too. */
  | { readonly status: "rejected"; readonly code: string }

export type StepsSince =
  | { readonly status: "steps"; readonly version: number; readonly steps: StoredStep[] }
  | { readonly status: "gap"; readonly version: number }

export type Transport = {
  post(batch: StepBatch): Promise<AppendAnswer>
  since(version: number): Promise<StepsSince>
}

export type SyncHost = {
  readonly schema: Schema
  state(): EditorState
  dispatch(tr: Transaction): void
}

export type SyncOptions = {
  readonly host: SyncHost
  readonly paperId: string
  readonly clientId: string
  readonly transport: Transport
  readonly store: PendingStore
  readonly gate: IncomingGate
  /** The confirmed document at the collab plugin's version. */
  readonly doc: Node
  /** This client's steps the server already holds, from a recovered record. */
  readonly confirmed?: number
  /** When the person last typed, for the idle NFC fold. */
  readonly lastInput: () => number
  readonly now?: () => number
  /** The server no longer holds the steps this tab needs. The tab must reload. */
  readonly onGap: () => void
  /**
   * The server will not take these steps. From then on the Paper is local-only: nothing is
   * sent or pulled, and every change is saved to the pending store, marked refused, until the
   * person discards it.
   */
  readonly onRefused: (code: string) => void
  /** The recovered record was refused before, so this tab starts local-only. */
  readonly refused?: string
}

export type BatchLimits = { readonly steps: number; readonly bytes: number }

/** Half the body limit goes to steps; the rest is room for the whole text on a `gap` resend. */
export const SEND_LIMITS: BatchLimits = {
  steps: MAX_STEPS_PER_BATCH,
  bytes: MAX_STEP_BATCH_BYTES / 2,
}

const utf8 = new TextEncoder()

/**
 * The first unsaved steps that fit in one POST, numbered from `firstSeq`. Taking a prefix keeps
 * `(clientId, seq)` in order, so the next tick sends the rest and a lost answer's resend is the
 * same batch. The server checks NFC on each batch's result, so a cut that would leave a base
 * letter apart from its tone mark moves back to where the text is NFC.
 */
export function nextBatch(
  base: Node,
  steps: readonly Step[],
  firstSeq: number,
  limits: BatchLimits = SEND_LIMITS,
): { seq: number; step: unknown }[] {
  const batch: { seq: number; step: unknown }[] = []
  let bytes = 0
  for (const step of steps) {
    if (batch.length === limits.steps) break
    const json = step.toJSON()
    const size = utf8.encode(JSON.stringify({ seq: firstSeq + batch.length, step: json })).length
    if (batch.length > 0 && bytes + size > limits.bytes) break
    batch.push({ seq: firstSeq + batch.length, step: json })
    bytes += size + 1
  }
  if (batch.length === steps.length) return batch

  const docs: Node[] = []
  let doc = base
  for (const step of steps.slice(0, batch.length)) {
    const next = step.apply(doc).doc
    if (!next) return batch
    docs.push((doc = next))
  }
  for (let size = batch.length; size > 0; size--) {
    if (docIsNfc(docs[size - 1]!)) return batch.slice(0, size)
  }
  return batch
}

/** Typing settles this long before a fold may rewrite a word. */
const FOLD_IDLE_MS = 250
/** After this long idle, the word at the caret is folded too, so sending never stalls. */
const CARET_FOLD_IDLE_MS = 2000
/** Own steps kept for replay before the saved base moves up. */
const MAX_REPLAY = 300
/** With nothing to send, the tab asks for other tabs' steps this often. */
const PULL_EVERY_MS = 1000

/**
 * The Paper's collab client. Every tick (300 to 500 ms) it saves the unconfirmed steps to the
 * pending store, then sends them with `(clientId, seq)`. Everything that writes to the view
 * goes through the incoming gate.
 */
export class PaperSync {
  private confirmedDoc: Node
  private confirmed: number
  private busy = false
  private lastPull = 0
  private stopped = false
  private refused: string | null
  private saving: Promise<void> = Promise.resolve()
  private base: { version: number; doc: Node; json: PaperDocJson | null; confirmed: number }
  private ownSinceBase: unknown[] = []
  private savedKey = ""
  private readonly now: () => number
  private readonly o: SyncOptions

  constructor(o: SyncOptions) {
    this.o = o
    this.confirmedDoc = o.doc
    this.confirmed = o.confirmed ?? 0
    this.base = {
      version: getVersion(o.host.state()),
      doc: o.doc,
      json: null,
      confirmed: this.confirmed,
    }
    this.now = o.now ?? (() => performance.now())
    this.refused = o.refused ?? null
  }

  stop(): void {
    this.stopped = true
  }

  /** Whether the server refused this tab's steps, so they live only in this browser. */
  get local(): boolean {
    return this.refused !== null
  }

  /** Call on every document change. While refused, the change is saved at once. */
  changed(): void {
    if (this.refused !== null) void this.saveLocal()
  }

  /** Stops saving, waits for the last write, and drops this tab's steps from the store. */
  async discard(): Promise<void> {
    this.stopped = true
    await this.saving
    await this.o.store.remove(this.o.paperId, this.o.clientId)
  }

  /** Whether every step this tab made is on the server. */
  get settled(): boolean {
    return sendableSteps(this.o.host.state()) === null
  }

  async tick(): Promise<void> {
    if (this.busy || this.stopped) return
    this.busy = true
    try {
      await this.fold()
      if (this.refused !== null) {
        await this.saveLocal()
        return
      }
      const sendable = sendableSteps(this.o.host.state())
      if (!sendable) {
        if (this.now() - this.lastPull >= PULL_EVERY_MS) await this.pull()
        return
      }
      if (!docIsNfc(this.o.host.state().doc)) return
      await this.save(sendable.steps.map((s) => s.toJSON()))
      const steps = nextBatch(this.confirmedDoc, sendable.steps, this.confirmed)
      const answer = await this.o.transport.post({
        version: sendable.version,
        clientId: this.o.clientId,
        steps,
      })
      await this.answer(answer, { version: sendable.version, clientId: this.o.clientId, steps })
    } catch {
      // Offline or a server error: the steps stay unconfirmed and in the store for the next tick.
    } finally {
      this.busy = false
    }
  }

  private async answer(answer: AppendAnswer, sent: StepBatch): Promise<void> {
    switch (answer.status) {
      case "accepted":
        await this.receive(
          sent.steps.map((s, i) => ({
            ...s,
            version: sent.version + i + 1,
            clientId: sent.clientId,
          })),
        )
        return
      case "behind":
        await this.receive(answer.steps)
        return
      case "gap":
        if (!answer.recovered) {
          await this.o.transport
            .post({ ...sent, doc: this.o.host.state().doc.toJSON() as PaperDocJson })
            .catch(() => undefined)
        }
        this.stop()
        this.o.onGap()
        return
      case "refused":
      case "rejected":
        await this.refuse(answer.code)
        return
      case "seq_reused": {
        // A resend that grew after a lost answer holds steps the server already has. Reading
        // the log confirms those, and the rest go next tick under new seqs.
        const confirmed = this.confirmed
        await this.pull()
        if (this.confirmed === confirmed) await this.refuse(answer.status)
        return
      }
    }
  }

  private async refuse(code: string): Promise<void> {
    this.refused = code
    await this.saveLocal()
    this.o.onRefused(code)
  }

  /** Saves every unconfirmed step, NFC or not, so nothing typed while refused is lost. */
  private saveLocal(): Promise<void> {
    const sendable = sendableSteps(this.o.host.state())
    if (!sendable || this.stopped) return this.saving
    const steps = sendable.steps.map((s) => s.toJSON())
    this.saving = this.saving.then(() => this.save(steps)).catch(() => undefined)
    return this.saving
  }

  private async pull(): Promise<void> {
    this.lastPull = this.now()
    const res = await this.o.transport.since(getVersion(this.o.host.state()))
    if (res.status === "gap") {
      this.stop()
      this.o.onGap()
      return
    }
    if (res.steps.length > 0) await this.receive(res.steps)
  }

  /** Applies steps from the log in order, rebasing this tab's unconfirmed ones over them. */
  private receive(stored: readonly StoredStep[]): Promise<void> {
    return new Promise<void>((resolve) => {
      this.o.gate.run(() => {
        const state = this.o.host.state()
        const fresh = stored.filter((s) => s.version > getVersion(state))
        if (fresh.length > 0) {
          const steps = fresh.map((s) => Step.fromJSON(this.o.host.schema, s.step))
          const ids = fresh.map((s) => s.clientId)
          this.o.host.dispatch(
            receiveTransaction(state, steps, ids, { mapSelectionBackward: true }),
          )
          let foreign = false
          for (const [i, step] of steps.entries()) {
            this.confirmedDoc = step.apply(this.confirmedDoc).doc!
            if (ids[i] === this.o.clientId) {
              this.confirmed++
              this.ownSinceBase.push(fresh[i]!.step)
            } else {
              foreign = true
            }
          }
          if (foreign || this.ownSinceBase.length > MAX_REPLAY)
            this.rebase(getVersion(this.o.host.state()))
        }
        resolve()
      })
    }).then(() => this.persist())
  }

  private async fold(): Promise<void> {
    const idle = this.now() - this.o.lastInput()
    if (idle < FOLD_IDLE_MS || docIsNfc(this.o.host.state().doc)) return
    await new Promise<void>((resolve) => {
      this.o.gate.run(() => {
        const tr = foldToNfc(this.o.host.state(), idle >= CARET_FOLD_IDLE_MS)
        if (tr) this.o.host.dispatch(tr)
        resolve()
      })
    })
  }

  private async persist(): Promise<void> {
    const sendable = sendableSteps(this.o.host.state())
    if (sendable) await this.save(sendable.steps.map((s) => s.toJSON()))
    else {
      this.rebase(getVersion(this.o.host.state()))
      this.savedKey = ""
      await this.o.store.remove(this.o.paperId, this.o.clientId)
    }
  }

  /** Moves the saved base up to the confirmed document, once other steps make replay unsafe. */
  private rebase(version: number): void {
    this.base = { version, doc: this.confirmedDoc, json: null, confirmed: this.confirmed }
    this.ownSinceBase = []
  }

  /**
   * Saves the base document and this tab's steps since it. Own confirmed steps stay in the
   * list, so typing alone never re-serializes the whole document; replaying them on the base
   * gives the confirmed document, and the server answers their resend as already held.
   */
  private save(unconfirmed: readonly unknown[]): Promise<void> {
    const steps = [...this.ownSinceBase, ...unconfirmed]
    const key = `${this.base.version}:${steps.length}:${this.refused ?? ""}`
    if (key === this.savedKey) return Promise.resolve()
    this.savedKey = key
    this.base.json ??= this.base.doc.toJSON() as PaperDocJson
    return this.o.store.save({
      paperId: this.o.paperId,
      clientId: this.o.clientId,
      version: this.base.version,
      doc: this.base.json,
      steps,
      confirmed: this.base.confirmed,
      ...(this.refused !== null && { refused: this.refused }),
    })
  }
}
