import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm"
import { Hono } from "hono"
import {
  type Project,
  type ProjectItemKind,
  projectAggregate,
  projectToggleItem,
} from "../../domain/project/project.ts"
import { dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { coachChats } from "../db/schema/coach.ts"
import { papers } from "../db/schema/paper.ts"
import { projects } from "../db/schema/project.ts"
import { type Tx, userRead } from "../db/user-tx.ts"
import type { ApiDeps } from "../registry/http.ts"
import type { Repository } from "../registry/repositories.ts"

type ProjectRecord = typeof projects.$inferSelect

function toRow(r: ProjectRecord): Project {
  return {
    id: r.id,
    version: r.version,
    deletedAt: r.deletedAt ? instantFromDate(r.deletedAt) : null,
    name: r.name,
    items: r.items,
    createdAt: instantFromDate(r.createdAt),
  }
}

export const projectRepository: Repository<Project> = {
  kind: projectAggregate,
  async load(tx, ids) {
    if (ids.length === 0) return new Map()
    const rows = await tx.db
      .select()
      .from(projects)
      .where(and(eq(projects.userId, tx.userId), inArray(projects.id, [...ids])))
    return new Map(rows.map((r) => [r.id, toRow(r)]))
  },
  /** Adding to a Project needs a live CV or chat of this person's. */
  async refuse(tx, command, input) {
    if (command !== projectToggleItem.name) return null
    const { item, on } = projectToggleItem.input.parse(input)
    if (!on) return null
    const found =
      item.kind === "paper"
        ? await tx.db
            .select({ id: papers.id })
            .from(papers)
            .where(
              and(eq(papers.userId, tx.userId), eq(papers.id, item.id), isNull(papers.deletedAt)),
            )
        : await tx.db
            .select({ id: coachChats.id })
            .from(coachChats)
            .where(and(eq(coachChats.userId, tx.userId), eq(coachChats.id, item.id)))
    return found.length > 0 ? null : { code: "not_found" }
  },
  writes(tx, before, next) {
    return [...next.values()].map((row) => {
      const values = {
        name: row.name,
        items: [...row.items],
        deletedAt: row.deletedAt ? dateFromInstant(row.deletedAt) : null,
        updatedAt: sql`now()`,
      }
      if (!before.has(row.id)) {
        return tx.db.insert(projects).values({
          id: row.id,
          userId: tx.userId,
          version: 1,
          createdAt: dateFromInstant(row.createdAt),
          ...values,
        })
      }
      return tx.db
        .update(projects)
        .set({ ...values, version: sql`${projects.version} + 1` })
        .where(and(eq(projects.userId, tx.userId), eq(projects.id, row.id)))
    })
  },
}

export type ProjectItemView = {
  readonly kind: ProjectItemKind
  readonly id: string
  readonly title: string
}

export type ProjectView = {
  readonly id: string
  readonly name: string
  readonly items: readonly ProjectItemView[]
}

/**
 * The person's live Projects, oldest first as the sidebar lists them, each with the titles of
 * what it holds. A deleted or missing CV or chat drops out.
 */
export async function listProjects(tx: Tx): Promise<ProjectView[]> {
  const rows = await tx.db
    .select()
    .from(projects)
    .where(and(eq(projects.userId, tx.userId), isNull(projects.deletedAt)))
    .orderBy(asc(projects.createdAt), asc(projects.id))
  const ids = (kind: ProjectItemKind) =>
    rows.flatMap((r) => r.items.filter((i) => i.kind === kind).map((i) => i.id))
  const paperIds = ids("paper")
  const chatIds = ids("chat")
  const titles = new Map<string, string>()
  if (paperIds.length > 0) {
    const found = await tx.db
      .select({ id: papers.id, title: papers.title })
      .from(papers)
      .where(
        and(eq(papers.userId, tx.userId), inArray(papers.id, paperIds), isNull(papers.deletedAt)),
      )
    for (const p of found) titles.set(p.id, p.title)
  }
  if (chatIds.length > 0) {
    const found = await tx.db
      .select({ id: coachChats.id, title: coachChats.title })
      .from(coachChats)
      .where(and(eq(coachChats.userId, tx.userId), inArray(coachChats.id, chatIds)))
    for (const c of found) titles.set(c.id, c.title)
  }
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    items: r.items.flatMap((i) => {
      const title = titles.get(i.id)
      return title === undefined ? [] : [{ ...i, title }]
    }),
  }))
}

export function projectRoutes(deps: ApiDeps): Hono {
  const api = new Hono()
  api.get("/projects", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    return c.json({ projects: await listProjects(userRead(deps.db, userId)) })
  })
  return api
}
