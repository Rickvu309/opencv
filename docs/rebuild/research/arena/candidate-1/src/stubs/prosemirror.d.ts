// Minimal local stubs. The real packages are pinned in the repo (prosemirror-view 1.44.0 forced
// through pnpm.overrides so @tiptap/pm's ^1.42.6 cannot pull a second copy).

declare module "prosemirror-model" {
  export class Schema {
    readonly nodes: Record<string, NodeType>;
    readonly marks: Record<string, MarkType>;
  }
  export class NodeType {
    readonly name: string;
  }
  export class MarkType {
    readonly name: string;
  }
  export class Node {
    readonly type: NodeType;
    readonly attrs: Readonly<Record<string, unknown>>;
    readonly textContent: string;
    toJSON(): unknown;
    static fromJSON(schema: Schema, json: unknown): Node;
  }
}

declare module "prosemirror-transform" {
  import type { Node, Schema } from "prosemirror-model";
  export class Step {
    toJSON(): unknown;
    static fromJSON(schema: Schema, json: unknown): Step;
    apply(doc: Node): { doc: Node | null; failed: string | null };
  }
}

declare module "prosemirror-state" {
  import type { Node } from "prosemirror-model";
  export class EditorState {
    readonly doc: Node;
  }
  export class Transaction {
    setMeta(key: string, value: unknown): this;
  }
}

declare module "prosemirror-view" {
  import type { EditorState, Transaction } from "prosemirror-state";
  export class EditorView {
    readonly state: EditorState;
    readonly composing: boolean;
    dispatch(tr: Transaction): void;
  }
}

declare module "prosemirror-collab" {
  import type { EditorState, Transaction } from "prosemirror-state";
  import type { Step } from "prosemirror-transform";
  export function receiveTransaction(
    state: EditorState,
    steps: readonly Step[],
    clientIDs: readonly (string | number)[],
    options?: { mapSelectionBackward?: boolean },
  ): Transaction;
  export function sendableSteps(state: EditorState): { version: number; steps: readonly Step[]; clientID: string | number } | null;
  export function getVersion(state: EditorState): number;
}
