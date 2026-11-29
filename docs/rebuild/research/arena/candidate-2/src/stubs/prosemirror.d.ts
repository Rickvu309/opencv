/** Local stubs: the sketch typechecks without installing ProseMirror. Only what paper/authority.ts names. */
declare module "prosemirror-model" {
  export interface Node { toJSON(): unknown; readonly textContent: string }
  export class Schema { constructor(spec: unknown); nodeFromJSON(json: unknown): Node }
}
declare module "prosemirror-transform" {
  export interface Step { toJSON(): { stepType: string; [k: string]: unknown } }
}
declare module "prosemirror-collab" {
  export function receiveTransaction(state: unknown, steps: readonly unknown[], clientIDs: readonly (string | number)[]): unknown;
  export function sendableSteps(state: unknown): { version: number; steps: readonly unknown[]; clientID: string | number } | null;
}
