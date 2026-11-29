import { Step } from '@tiptap/pm/transform'
import { receiveTransaction, sendableSteps, getVersion } from 'prosemirror-collab'

export class SyncClient {
  constructor({ authority, schema, getState, dispatch, hold = () => false, onBeforeApply = () => {}, onApplied = () => {}, canSend = () => true }) {
    this.authority = authority
    this.schema = schema
    this.getState = getState
    this.dispatch = dispatch
    this.hold = hold
    this.onBeforeApply = onBeforeApply
    this.onApplied = onApplied
    this.canSend = canSend
    this.stats = { sent: 0, behind: 0, refused: 0, applied: 0, deferred: 0 }
  }

  send() {
    const s = sendableSteps(this.getState())
    if (!s || !this.canSend()) return null
    const res = this.authority.receive({
      version: s.version,
      steps: s.steps.map((x) => x.toJSON()),
      clientID: s.clientID,
    })
    if (res.status === 'accepted') this.stats.sent += s.steps.length
    else if (res.status === 'behind') this.stats.behind++
    else this.stats.refused++
    return res
  }

  pull() {
    const state = this.getState()
    const { steps, clientIDs } = this.authority.since(getVersion(state))
    if (!steps.length) return 0
    if (this.hold()) {
      this.stats.deferred++
      return 0
    }
    const parsed = steps.map((j) => Step.fromJSON(this.schema, j))
    this.onBeforeApply(steps.length, clientIDs)
    const tr = receiveTransaction(state, parsed, clientIDs, { mapSelectionBackward: true })
    this.dispatch(tr)
    this.stats.applied += steps.length
    this.onApplied(steps.length, clientIDs)
    return steps.length
  }

  settle(maxRounds = 20) {
    for (let i = 0; i < maxRounds; i++) {
      this.pull()
      const sent = this.send()
      if (!sent && getVersion(this.getState()) === this.authority.version) return true
    }
    return false
  }
}
