/**
 * THE registry. The only file that imports every context. Everything that enumerates commands
 * (dispatcher, HTTP shell, Coach tools, client hook types, tests) reads `REGISTRY`; nobody keeps their own list.
 * Adding a command = adding it to its context's `commandMap(...)`. Adding a context = one spread below.
 */
import type { z } from "zod";
import { accountCommands } from "./account/commands";
import { applyCommands } from "./apply/commands";
import { coachCommands } from "./coach/commands";
import type { Actor, AnyCommand, Refusal, RowVersion } from "./core/command";
import type { CommandId, ReceiptId } from "./core/ids";
import { receiptCommands } from "./core/receipts";
import { toolsFrom } from "./core/tools";
import { paperCommands } from "./paper/commands";

function disjoint<const T extends readonly Readonly<Record<string, AnyCommand>>[]>(...maps: T): T {
  const seen = new Set<string>();
  for (const m of maps) for (const k of Object.keys(m)) {
    if (seen.has(k)) throw new Error(`command ${k} declared twice`);
    seen.add(k);
  }
  return maps;
}
disjoint(applyCommands, paperCommands, coachCommands, accountCommands, receiptCommands);

export const REGISTRY = { ...applyCommands, ...paperCommands, ...coachCommands, ...accountCommands, ...receiptCommands } as const satisfies Readonly<Record<string, AnyCommand>>;
export type Registry = typeof REGISTRY;
export type CommandName = keyof Registry;
export const isCommandName = (s: string): s is CommandName => Object.hasOwn(REGISTRY, s);

export type InputOf<N extends CommandName> = z.output<Registry[N]["input"]>;
export type ResultOf<N extends CommandName> =
  Registry[N] extends { readonly apply: (...a: never[]) => { readonly ok: true; readonly result: infer R } | { readonly ok: false } } ? R
  : Registry[N] extends { readonly run: (...a: never[]) => Promise<infer R> } ? R
  : Registry[N] extends { readonly _result?: infer R } ? R
  : never;

/** What every caller of every command gets back. One shape. */
export type Outcome<R> =
  | { readonly ok: true; readonly result: R; readonly receiptId: ReceiptId | null; readonly boardVersion: number | null; readonly prevBoardVersion: number | null; readonly replayed: boolean }
  | { readonly ok: false; readonly refusal: Refusal };

export interface CallOpts {
  readonly commandId: CommandId;
  /** Server derives the actor from the session or run; the browser never supplies it. Present here for the in-process callers (Coach, system). */
  readonly actor: Actor;
  /** Guard: refuse `out_of_date` unless these rows are still at these versions. Proposals use it. */
  readonly expect?: readonly RowVersion[];
}

/** In-process dispatcher: the Coach tool port, jobs and tests call this. The HTTP route is a thin parse-then-call over the same thing. */
export interface Dispatcher {
  run<N extends CommandName>(name: N, input: InputOf<N>, opts: CallOpts): Promise<Outcome<ResultOf<N>>>;
}

export const COACH_TOOLS = toolsFrom(REGISTRY);
