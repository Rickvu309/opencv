// Local stand-ins for libraries that are not installed in this sketch.
declare module "prosemirror-model" {
  export interface NodeJSON { type: string; attrs?: Record<string, unknown>; content?: NodeJSON[]; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] }
  export class Node { toJSON(): NodeJSON; textContent: string }
  export class Schema { nodeFromJSON(json: NodeJSON): Node }
}
declare module "prosemirror-transform" {
  export class Step { toJSON(): Record<string, unknown> }
}
declare module "better-auth" {
  export interface AuthSession { user: { id: string; email: string }; session: { id: string } }
  export interface Auth { api: { getSession(input: { headers: Headers }): Promise<AuthSession | null> } }
}
