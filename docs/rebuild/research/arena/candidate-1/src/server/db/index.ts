import type { UserId } from "../../domain/ids.ts";

/** An open transaction already scoped to one user. Every read and write helper takes one. */
export type Tx = { readonly userId: UserId; readonly __tx: unique symbol };

/**
 * Opens a transaction and takes the per-user write lock (SELECT ... FROM user_clock WHERE
 * user_id = $1 FOR UPDATE). Every command for a user serializes on that row, which is also where
 * board_version lives, so "bump board_version in the same transaction" and "one writer per user"
 * are the same mechanism. Paper step appends lock the paper row instead, so typing never waits
 * on the board.
 */
export async function withUserTx<T>(userId: UserId, lock: "user_clock" | { readonly paper: string }, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void userId;
  void lock;
  void fn;
  throw new Error("not implemented");
}
