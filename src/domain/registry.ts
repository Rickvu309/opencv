import { favoriteToggle } from "./account/favorites.ts"
import type { AnyCommand, AnyRead } from "./change/index.ts"
import { noteGet, noteSet } from "./demo/note.ts"
import { paperCreate } from "./paper/commands/paper-create.ts"
import { paperDelete } from "./paper/commands/paper-delete.ts"
import { paperDuplicate } from "./paper/commands/paper-duplicate.ts"
import { paperRename } from "./paper/commands/paper-rename.ts"

/** The one list of commands. HTTP routing, the typed web client and the Coach tools derive from it. */
export const ALL_COMMANDS = [
  noteSet,
  favoriteToggle,
  paperCreate,
  paperRename,
  paperDuplicate,
  paperDelete,
] as const
export const ALL_READS = [noteGet] as const

export type Command = (typeof ALL_COMMANDS)[number]
export type CommandName = Command["name"]
export type CommandByName<N extends CommandName> = Extract<Command, { readonly name: N }>
export type InputOf<N extends CommandName> = CommandByName<N>["input"]["_zod"]["output"]

export type Read = (typeof ALL_READS)[number]
export type ReadName = Read["name"]
export type ReadInputOf<N extends ReadName> = Extract<
  Read,
  { readonly name: N }
>["input"]["_zod"]["output"]

export function commandByName(name: string): AnyCommand | undefined {
  return (ALL_COMMANDS as readonly AnyCommand[]).find((c) => c.name === name)
}

export function readByName(name: string): AnyRead | undefined {
  return (ALL_READS as readonly AnyRead[]).find((r) => r.name === name)
}
