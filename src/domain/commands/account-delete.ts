import { z } from "zod"

/** W6.5: the word the person types before Delete account opens. */
export const DELETE_WORD = "DELETE"

export const confirmsDelete = (typed: string) => typed === DELETE_WORD

export const DeleteAccountInput = z.strictObject({ confirm: z.literal(DELETE_WORD) })
