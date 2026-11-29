import { APPLY_COMMANDS } from "./apply/index.ts";
import type { AnyCommand } from "./change/index.ts";
import { PAPER_COMMANDS } from "./paper/index.ts";

/**
 * The one list of commands. HTTP routing, the Coach tool catalog, the typed web client and the
 * "every command has a test" check all derive from it. Settings commands (prefs.set,
 * waitlist.join, favorite.toggle) join through their module's array the same way.
 */
export const ALL_COMMANDS = [...APPLY_COMMANDS, ...PAPER_COMMANDS] as const;

export type Command = (typeof ALL_COMMANDS)[number];
export type CommandName = Command["name"];
export type CommandByName<N extends CommandName> = Extract<Command, { readonly name: N }>;
export type InputOf<N extends CommandName> = CommandByName<N> extends { readonly input: { readonly _zod: { readonly output: infer I } } } ? I : never;

export function commandByName(name: string): AnyCommand | undefined {
  return (ALL_COMMANDS as readonly AnyCommand[]).find((c) => c.name === name);
}
