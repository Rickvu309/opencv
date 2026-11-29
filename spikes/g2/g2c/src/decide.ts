export type ClientVersions = {
  lastAcked: number
  lastKnown: number
  pending: number
}

export type SnapshotDecision =
  | { apply: true }
  | { apply: false; refetch: "after-drain" }

export type AckDecision = { refetch: "when-idle" | "never" }

export function decideSnapshot(
  state: ClientVersions,
  snapshot: { version: number },
): SnapshotDecision {
  if (snapshot.version >= state.lastAcked && state.pending === 0) {
    return { apply: true }
  }
  return { apply: false, refetch: "after-drain" }
}

export function decideAck(
  state: ClientVersions,
  ack: { version: number; prev: number },
): AckDecision {
  return ack.prev === state.lastKnown ? { refetch: "never" } : { refetch: "when-idle" }
}
