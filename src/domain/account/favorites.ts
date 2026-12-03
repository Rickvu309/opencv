import { z } from "zod"
import { type AggregateRow, defineAggregate, defineCommand } from "../change/index.ts"
import { ok } from "../result.ts"
import type { Instant } from "../time.ts"

/** A favorite is a paper or a job, nothing else. */
export const FAVORITE_KINDS = ["paper", "job"] as const
export const FavoriteKind = z.enum(FAVORITE_KINDS)
export type FavoriteKind = z.infer<typeof FavoriteKind>

/**
 * Keyed by the favorited paper or job, so one target has at most one favorite. The title is
 * read from `papers` or `jobs` at list time, so a rename never leaves a stale favorite.
 */
export type Favorite = AggregateRow & {
  readonly kind: FavoriteKind
  readonly favoritedAt: Instant
}

export const favoriteAggregate = defineAggregate<Favorite>({ name: "favorite" })

/** `on` names the state the person asked for, so a repeat from a second tab changes nothing. */
export const favoriteToggle = defineCommand({
  name: "favorite.toggle",
  aggregate: favoriteAggregate,
  input: z.strictObject({ kind: FavoriteKind, targetId: z.uuid(), on: z.boolean() }),
  coach: { tool: "never" },
  locate: (input) => [input.targetId],
  run(slice, input, ctx) {
    const row = slice.get(input.targetId)
    const result = { on: input.on }
    if (input.on === Boolean(row)) return ok({ next: new Map(), result })
    if (row) {
      return ok({ next: new Map([[row.id, { ...row, deletedAt: ctx.clock.now }]]), result })
    }
    const created: Favorite = {
      id: input.targetId,
      version: 0,
      deletedAt: null,
      kind: input.kind,
      favoritedAt: ctx.clock.now,
    }
    return ok({ next: new Map([[created.id, created]]), result })
  },
})
