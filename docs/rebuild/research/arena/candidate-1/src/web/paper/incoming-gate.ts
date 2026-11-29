import type { Step } from "prosemirror-transform";
import type { EditorView } from "prosemirror-view";

/**
 * Remote steps (other tabs, the Coach, Keep/Undo resolution) never touch the DOM while the person
 * is mid-word. Two input models, two triggers:
 *   - composition IMEs (macOS Telex, Windows built-in, iOS, Android): hold while view.composing,
 *     release on compositionend + one animation frame;
 *   - backspace-replace IMEs (Unikey, EVKey, OpenKey) never compose: hold for one frame after
 *     every Backspace keydown and until the following input event lands.
 * Held steps are applied in arrival order with one receiveTransaction, so collab rebases the
 * person's unconfirmed steps over them. Coach steps arrive with addToHistory false (collab does
 * this for remote steps), so Ctrl+Z only undoes the person's own typing.
 */
export type GateState =
  | { readonly kind: "open" }
  | { readonly kind: "held"; readonly reason: "composing" | "backspace_frame"; readonly queue: readonly { readonly steps: readonly Step[]; readonly clientIds: readonly string[] }[] };

export interface IncomingGate {
  /** Called by the step stream. Applies now if open, else queues. */
  offer(steps: readonly Step[], clientIds: readonly string[]): void;
  readonly state: GateState;
  destroy(): void;
}

export function createIncomingGate(view: EditorView): IncomingGate {
  // TODO: listen compositionstart/compositionend and keydown(Backspace) + input on view.dom;
  // release: requestAnimationFrame(() => view.dispatch(receiveTransaction(view.state, flat, ids)))
  void view;
  throw new Error("not implemented");
}
