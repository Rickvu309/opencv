import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm"
import { Hono } from "hono"
import { type Favorite, favoriteAggregate } from "../../domain/account/favorites.ts"
import { dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { favorites } from "../db/schema/account.ts"
import { papers } from "../db/schema/paper.ts"
import { type Tx, userRead } from "../db/user-tx.ts"
import type { ApiDeps } from "../registry/http.ts"
import type { Repository } from "../registry/repositories.ts"

type FavoriteRecord = typeof favorites.$inferSelect

function toRow(r: FavoriteRecord): Favorite {
  return {
    id: r.targetId,
    version: r.version,
    deletedAt: r.deletedAt ? instantFromDate(r.deletedAt) : null,
    kind: r.kind,
    title: r.title,
    favoritedAt: instantFromDate(r.favoritedAt),
  }
}

export const favoriteRepository: Repository<Favorite> = {
  kind: favoriteAggregate,
  async load(tx, ids) {
    if (ids.length === 0) return new Map()
    const rows = await tx.db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, tx.userId), inArray(favorites.targetId, [...ids])))
    return new Map(rows.map((r) => [r.targetId, toRow(r)]))
  },
  writes(tx, _before, next) {
    return [...next.values()].map((row) => {
      const values = {
        kind: row.kind,
        title: row.title,
        favoritedAt: dateFromInstant(row.favoritedAt),
        deletedAt: row.deletedAt ? dateFromInstant(row.deletedAt) : null,
        updatedAt: sql`now()`,
      }
      // A retired favorite is not in the command's live slice, so turning it back on upserts it.
      return tx.db
        .insert(favorites)
        .values({ userId: tx.userId, targetId: row.id, version: 1, ...values })
        .onConflictDoUpdate({
          target: [favorites.userId, favorites.targetId],
          set: { ...values, version: sql`${favorites.version} + 1` },
        })
    })
  },
}

export type FavoriteView = Pick<Favorite, "kind"> & {
  readonly targetId: string
  readonly title: string
}

/**
 * The person's live favorites, oldest first, as the sidebar lists them. A paper favorite
 * takes its title from `papers` and drops out while the paper is deleted or missing.
 */
export async function listFavorites(tx: Tx): Promise<FavoriteView[]> {
  const rows = await tx.db
    .select({
      targetId: favorites.targetId,
      kind: favorites.kind,
      title: sql<string>`coalesce(${papers.title}, ${favorites.title})`,
    })
    .from(favorites)
    .leftJoin(
      papers,
      and(
        eq(favorites.kind, "paper"),
        eq(papers.id, favorites.targetId),
        eq(papers.userId, favorites.userId),
        isNull(papers.deletedAt),
      ),
    )
    .where(
      and(
        eq(favorites.userId, tx.userId),
        isNull(favorites.deletedAt),
        or(eq(favorites.kind, "job"), isNotNull(papers.id)),
      ),
    )
    .orderBy(asc(favorites.favoritedAt), asc(favorites.targetId))
  return rows
}

export function favoritesRoutes(deps: ApiDeps): Hono {
  const api = new Hono()
  api.get("/favorites", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    return c.json({ favorites: await listFavorites(userRead(deps.db, userId)) })
  })
  return api
}
