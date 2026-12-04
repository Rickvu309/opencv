export type Ok<T> = { readonly ok: true; readonly value: T }
export type Err<E> = { readonly ok: false; readonly error: E }
export type Result<T, E> = Ok<T> | Err<E>

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value })
export const err = <E>(error: E): Err<E> => ({ ok: false, error })

/** The one list of refusals. The UI turns each code into one sentence. */
export const REFUSAL_CODES = [
  "not_found",
  "forbidden",
  "out_of_date",
  "changed_since",
  "idempotency_mismatch",
  "duplicate",
  "limit_reached",
  "too_fast",
  "composing_hold",
  "schema",
  "not_nfc",
] as const

export type RefusalCode = (typeof REFUSAL_CODES)[number]

type RefusalDetails = {
  /** Also the answer for another person's row, so its existence never leaks. */
  not_found: object
  forbidden: { readonly reason: string }
  out_of_date: { readonly id: string; readonly expected: number; readonly actual: number }
  /** Undo skipped because these paths changed after the receipt. */
  changed_since: { readonly paths: readonly string[] }
  /** The same command id came back with a different input. */
  idempotency_mismatch: object
  duplicate: { readonly existing: { readonly id: string } }
  limit_reached: { readonly resetsAt: string }
  /** A rate limit or a full line. Try again after this many milliseconds. */
  too_fast: { readonly retryAfterMs: number }
  composing_hold: object
  schema: { readonly path: string; readonly message: string }
  not_nfc: { readonly path: string }
}

export type Refusal = { [C in RefusalCode]: { readonly code: C } & RefusalDetails[C] }[RefusalCode]
