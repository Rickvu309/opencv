import { z } from "zod"
import { type AggregateRow, defineAggregate, defineCommand } from "../change/index.ts"
import { ok } from "../result.ts"
import { toNfc } from "../text.ts"
import type { Instant } from "../time.ts"

/** A favorite is a paper or a job, nothing else. */
export const FAVORITE_KINDS = ["paper", "job"] as const
export const FavoriteKind = z.enum(FAVORITE_KINDS)
export type FavoriteKind = z.infer<typeof FavoriteKind>

/** Keyed by the favorited paper or job, so one target has at most one favorite. */
export type Favorite = AggregateRow & {
  readonly kind: FavoriteKind
  readonly title: string
  readonly favoritedAt: Instant
}

export const favoriteAggregate = defineAggregate<Favorite>({ name: "favorite" })

/** `on` names the state the person asked for, so a repeat from a second tab changes nothing. */
export const favoriteToggle = defineCommand({
  name: "favorite.toggle",
  aggregate: favoriteAggregate,
  input: z.strictObject({
    kind: FavoriteKind,
    targetId: z.uuid(),
    title: z.string().trim().min(1).max(200),
    on: z.boolean(),
  }),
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
      title: toNfc(input.title),
      favoritedAt: ctx.clock.now,
    }
    return ok({ next: new Map([[created.id, created]]), result })
  },
})
