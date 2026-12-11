import { z } from "zod"

/** How long Document writing keeps a CV. One list, read by the composer and the Coach prompt. */
export const WRITING_LENGTHS = ["one-page", "two-pages"] as const
export const WritingLength = z.enum(WRITING_LENGTHS)
export type WritingLength = z.infer<typeof WritingLength>
