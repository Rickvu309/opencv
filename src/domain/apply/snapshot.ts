/**
 * The snap-back rule from gate G2c. `floor` is the highest board version this client has
 * applied, from an acknowledgement or a snapshot. `lastKnown` is the version it last saw.
 */
export type BoardSync = {
  readonly floor: number
  readonly lastKnown: number
  readonly pending: number
}

export type SnapshotDecision =
  | { readonly apply: true }
  | { readonly apply: false; readonly refetch: "after-drain" }

export type AckDecision = { readonly refetch: "when-idle" | "never" }

export function startSync(version: number): BoardSync {
  return { floor: version, lastKnown: version, pending: 0 }
}

/**
 * A snapshot from a refetch, a window focus or a pulse applies only if it is at least the
 * floor and no command is pending. Otherwise it is dropped and fetched again after the queue drains.
 */
export function decideSnapshot(
  state: BoardSync,
  snapshot: { readonly version: number },
): SnapshotDecision {
  return snapshot.version >= state.floor && state.pending === 0
    ? { apply: true }
    : { apply: false, refetch: "after-drain" }
}

/** An acknowledgement whose `prev` is not the version last known means another writer slipped in. */
export function decideAck(
  state: BoardSync,
  ack: { readonly version: number; readonly prev: number },
): AckDecision {
  return ack.prev === state.lastKnown ? { refetch: "never" } : { refetch: "when-idle" }
}

/** Applying a snapshot raises the floor, so an older snapshot still in flight is dropped. */
export function appliedSnapshot(state: BoardSync, version: number): BoardSync {
  return { ...state, floor: Math.max(state.floor, version), lastKnown: version }
}

export function appliedAck(state: BoardSync, version: number): BoardSync {
  return {
    floor: Math.max(state.floor, version),
    lastKnown: version,
    pending: Math.max(0, state.pending - 1),
  }
}
