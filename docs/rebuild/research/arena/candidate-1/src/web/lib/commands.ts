import type { CommandId, ReceiptId } from "../../domain/ids.ts";
import type { BoardAck } from "../../domain/apply/index.ts";
import type { Refusal } from "../../domain/result.ts";
import type { CommandName, InputOf } from "../../domain/registry.ts";

/**
 * The browser's only way to change user rows. Typed from the registry, so `send("job.move", ...)`
 * checks the input against the same zod output type the server parses. (Hono's `hc` gives
 * nothing here: the route is generic over :name.)
 *
 * - CommandId is generated here (crypto.randomUUID) once per user intent and reused on retry.
 * - All sends run in one TanStack mutation scope, in order.
 * - Before sending, the command's pure `run` produces the optimistic patch for the board state.
 */
export type SendResult =
  | { readonly ok: true; readonly receiptId: ReceiptId; readonly board: BoardAck | null }
  | { readonly ok: false; readonly refusal: Refusal };

export interface CommandClient {
  send<N extends CommandName>(name: N, input: InputOf<N>, options?: { readonly commandId?: CommandId }): Promise<SendResult>;
  /** W5.13 toast Undo, the Z shortcut. A new CommandId per click; the server refuses changed_since. */
  undo(receiptId: ReceiptId): Promise<SendResult>;
}

export declare const commands: CommandClient;
