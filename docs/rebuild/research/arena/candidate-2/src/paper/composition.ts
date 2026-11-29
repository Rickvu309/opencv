/**
 * Composition hold: when may the tab apply incoming server steps?
 *
 * The plan states the rule two ways: "never write ... the block being typed" (02 L242) and "hold incoming steps while
 * view.composing" (02 L270). They differ, and only one is implementable: steps are an ordered log whose positions
 * depend on all earlier steps, so holding steps for block B while applying later steps for block C reorders history.
 * The hold is therefore a FIFO over the whole batch queue, not per block. D-15.
 */
export interface EditorGate {
  readonly composing: boolean;
  /** ms since the last Backspace keydown; null if none in the last second. */
  readonly sinceBackspaceMs: number | null;
  readonly frameMs: number;
}
export type Hold = { readonly action: "apply" } | { readonly action: "hold"; readonly recheckInMs: number };

/** Unikey/EVKey never set `composing`; the Backspace window is their only signal. */
export function holdDecision(g: EditorGate): Hold {
  if (g.composing) return { action: "hold", recheckInMs: g.frameMs };
  if (g.sinceBackspaceMs !== null && g.sinceBackspaceMs < g.frameMs) return { action: "hold", recheckInMs: g.frameMs - g.sinceBackspaceMs };
  return { action: "apply" };
}
/** Safety valve: a held queue older than this is applied regardless, so a stuck composition cannot freeze Coach output forever. */
export const MAX_HOLD_MS = 5_000;
