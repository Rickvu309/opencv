import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm"
import { Hono } from "hono"
import { type Favorite, favoriteAggregate, favoriteToggle } from "../../domain/account/favorites.ts"
import { dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { favorites } from "../db/schema/account.ts"
import { jobs } from "../db/schema/apply.ts"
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
  /**
   * Turning on a favorite needs a live Paper or job of this person's, so no row points at
   * another person's or a deleted one.
   */
  async refuse(tx, _command, input) {
    const target = favoriteToggle.input.parse(input)
    if (!target.on) return null
    const table = target.kind === "paper" ? papers : jobs
    const [row] = await tx.db
      .select({ id: table.id })
      .from(table)
      .where(
        and(eq(table.userId, tx.userId), eq(table.id, target.targetId), isNull(table.deletedAt)),
      )
    return row ? null : { code: "not_found" }
  },
  writes(tx, _before, next) {
    return [...next.values()].map((row) => {
      const values = {
        kind: row.kind,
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
  /** A job's number, which its page is addressed by. Null for a paper. */
  readonly number: number | null
}

/**
 * How many favorites the sidebar lists. Board W3.2 at 900 px high has room for about 21
 * rows of 29 px between the Favorites label and the footer, so it shows 20.
 */
export const FAVORITES_SHOWN = 20

/**
 * The person's newest live favorites, at most `FAVORITES_SHOWN`, listed oldest first as the
 * sidebar shows them. A favorite takes its title from its paper or job and drops out while
 * that row is deleted or missing.
 */
export async function listFavorites(tx: Tx): Promise<FavoriteView[]> {
  const rows = await tx.db
    .select({
      targetId: favorites.targetId,
      kind: favorites.kind,
      title: sql<string>`coalesce(${papers.title}, ${jobs.role})`,
      number: jobs.number,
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
    .leftJoin(
      jobs,
      and(
        eq(favorites.kind, "job"),
        eq(jobs.id, favorites.targetId),
        eq(jobs.userId, favorites.userId),
        isNull(jobs.deletedAt),
      ),
    )
    .where(
      and(
        eq(favorites.userId, tx.userId),
        isNull(favorites.deletedAt),
        or(isNotNull(papers.id), isNotNull(jobs.id)),
      ),
    )
    .orderBy(desc(favorites.favoritedAt), desc(favorites.targetId))
    .limit(FAVORITES_SHOWN)
  return rows.reverse()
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
