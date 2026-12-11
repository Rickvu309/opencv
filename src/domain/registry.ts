import { favoriteToggle } from "./account/favorites.ts"
import { jobAdd } from "./apply/commands/job-add.ts"
import { jobDelete } from "./apply/commands/job-delete.ts"
import { jobEdit } from "./apply/commands/job-edit.ts"
import { jobSetInterview } from "./apply/commands/job-interview.ts"
import { jobLinkCv } from "./apply/commands/job-link-cv.ts"
import { jobMove } from "./apply/commands/job-move.ts"
import { jobSetOffer } from "./apply/commands/job-offer.ts"
import { stepAdd, stepRemove, stepToggle } from "./apply/commands/step.ts"
import type { AnyCommand, AnyRead } from "./change/index.ts"
import { prefsSet } from "./commands/prefs-set.ts"
import { waitlistJoin } from "./commands/waitlist-join.ts"
import { paperCreate } from "./paper/commands/paper-create.ts"
import { paperDelete } from "./paper/commands/paper-delete.ts"
import { paperDuplicate } from "./paper/commands/paper-duplicate.ts"
import { paperImport } from "./paper/commands/paper-import.ts"
import { paperRename } from "./paper/commands/paper-rename.ts"
import {
  projectCreate,
  projectDelete,
  projectRename,
  projectToggleItem,
} from "./project/project.ts"

/** The one list of commands. HTTP routing, the typed web client and the Coach tools derive from it. */
export const ALL_COMMANDS = [
  favoriteToggle,
  prefsSet,
  waitlistJoin,
  paperCreate,
  paperRename,
  paperDuplicate,
  paperImport,
  paperDelete,
  projectCreate,
  projectRename,
  projectDelete,
  projectToggleItem,
  jobAdd,
  jobMove,
  jobDelete,
  jobEdit,
  jobSetInterview,
  jobSetOffer,
  jobLinkCv,
  stepAdd,
  stepToggle,
  stepRemove,
] as const
export const ALL_READS = [] as const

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
