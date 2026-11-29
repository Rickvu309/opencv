export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<T, E> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

/**
 * Every refusal a command or tool can return. The UI maps each code to one sentence;
 * the Coach gets the same object as a tool_result with is_error.
 */
export type Refusal =
  | { readonly code: "not_found" } // also returned for another user's row: never reveal existence
  | { readonly code: "invalid"; readonly path: string; readonly message: string }
  | { readonly code: "duplicate"; readonly existing: { readonly id: string; readonly label: string } }
  | { readonly code: "out_of_date"; readonly id: string; readonly expectedVersion: number; readonly actualVersion: number }
  | { readonly code: "changed_since"; readonly paths: readonly string[] } // undo skipped
  | { readonly code: "capped"; readonly resetsAt: string }
  | { readonly code: "forbidden"; readonly reason: "coach_never" | "not_own_receipt" }
  | { readonly code: "idempotency_mismatch" }; // same CommandId, different input: HTTP 422
