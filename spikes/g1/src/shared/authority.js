import { Step, Transform } from '@tiptap/pm/transform'
import { applyOp, resolveChange, changeIdsOfRun, countChangeMarks, docIsNfc, indexDoc } from './coach.js'

export const COACH_CLIENT = 'coach'
export const SERVER_CLIENT = 'server'

export class Authority {
  constructor(schema, doc, { genId }) {
    this.schema = schema
    this.doc = doc
    this.genId = genId
    this.log = []
  }

  get version() {
    return this.log.length
  }

  since(version) {
    const slice = this.log.slice(version)
    return { steps: slice.map((e) => e.step), clientIDs: slice.map((e) => e.clientID) }
  }

  append(tr, clientID) {
    for (const step of tr.steps) this.log.push({ step: step.toJSON(), clientID })
    this.doc = tr.doc
  }

  receive({ version, steps, clientID }) {
    if (version !== this.version) return { status: 'behind', version: this.version }
    let doc = this.doc
    const parsed = []
    for (const json of steps) {
      const step = Step.fromJSON(this.schema, json)
      const res = step.apply(doc)
      if (res.failed) return { status: 'refused', reason: 'step_failed' }
      doc = res.doc
      parsed.push(step)
    }
    if (!docIsNfc(doc)) return { status: 'refused', reason: 'not_nfc' }
    if (countChangeMarks(doc) > countChangeMarks(this.doc)) return { status: 'refused', reason: 'client_change_mark' }
    for (const step of parsed) this.log.push({ step: step.toJSON(), clientID })
    this.doc = doc
    return { status: 'accepted', version: this.version }
  }

  coach(op, { runId, changeId = `chg_${this.genId()}` }) {
    const res = applyOp(this.doc, op, { schema: this.schema, changeId, runId, genId: this.genId })
    if (!res.ok) return res
    const before = this.doc
    this.append(res.tr, COACH_CLIENT)
    return { ok: true, changeId, version: this.version, named: res.named, newBlockId: res.newBlockId, before }
  }

  resolve(changeId, mode) {
    const res = resolveChange(this.doc, changeId, mode)
    if (!res.ok) return res
    this.append(res.tr, COACH_CLIENT)
    return { ok: true, version: this.version }
  }

  resolveRun(runId, mode) {
    const ids = changeIdsOfRun(this.doc, runId)
    const out = []
    for (const id of mode === 'revert' ? ids.reverse() : ids) out.push(this.resolve(id, mode))
    return out
  }

  tick(blockId, where = 'end', token = '\u00b7') {
    const entry = indexDoc(this.doc).get(blockId)
    if (!entry) return { ok: false, reason: 'no_such_block' }
    const start = entry.pos + 1
    const end = entry.pos + entry.node.nodeSize - 1
    const text = entry.node.textContent
    const present = where === 'start' ? text.startsWith(token) : text.endsWith(token)
    const tr = new Transform(this.doc)
    if (present) {
      if (where === 'start') tr.delete(start, start + token.length)
      else tr.delete(end - token.length, end)
    } else {
      tr.insert(where === 'start' ? start : end, this.schema.text(token))
    }
    this.append(tr, SERVER_CLIENT)
    return { ok: true, version: this.version, removed: present, delta: present ? -token.length : token.length }
  }
}
