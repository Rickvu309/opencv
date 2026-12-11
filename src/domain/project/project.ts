import { z } from "zod"
import { type AggregateRow, defineAggregate, defineCommand } from "../change/index.ts"
import { err, ok } from "../result.ts"
import { toNfc } from "../text.ts"
import type { Instant } from "../time.ts"

/** What a Project holds: CVs and letters, and chats. */
export const PROJECT_ITEM_KINDS = ["paper", "chat"] as const
export const ProjectItemKind = z.enum(PROJECT_ITEM_KINDS)
export type ProjectItemKind = z.infer<typeof ProjectItemKind>

export const ProjectItem = z.strictObject({ kind: ProjectItemKind, id: z.uuid() })
export type ProjectItem = z.infer<typeof ProjectItem>

/** How many things one Project holds, so its page and its row stay small. */
export const PROJECT_ITEMS_MAX = 200

/**
 * The sidebar's folder of CVs and chats, such as "Product roles". It keeps the ids of what it
 * holds; titles are read from `papers` and `coach_chats` at list time, and a deleted CV or chat
 * drops out of the list.
 */
export type Project = AggregateRow & {
  readonly name: string
  readonly items: readonly ProjectItem[]
  readonly createdAt: Instant
}

export const projectAggregate = defineAggregate<Project>({ name: "project" })

export const ProjectName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .transform((name) => toNfc(name))

export const projectCreate = defineCommand({
  name: "project.create",
  aggregate: projectAggregate,
  input: z.strictObject({ name: ProjectName }),
  coach: { tool: "never" },
  locate: () => [],
  run(_slice, input, ctx) {
    const id = ctx.ids.next<string>()
    const project: Project = {
      id,
      version: 0,
      deletedAt: null,
      name: input.name,
      items: [],
      createdAt: ctx.clock.now,
    }
    return ok({ next: new Map([[id, project]]), result: { projectId: id } })
  },
})

const live = (row: Project | undefined) => (row && !row.deletedAt ? row : null)

export const projectRename = defineCommand({
  name: "project.rename",
  aggregate: projectAggregate,
  input: z.strictObject({ projectId: z.uuid(), name: ProjectName }),
  coach: { tool: "never" },
  locate: (input) => [input.projectId],
  run(slice, input) {
    const row = live(slice.get(input.projectId))
    if (!row) return err({ code: "not_found" })
    if (row.name === input.name) return ok({ next: new Map(), result: null })
    return ok({ next: new Map([[row.id, { ...row, name: input.name }]]), result: null })
  },
})

/** Deleting a Project keeps its CVs and chats; they stay in My CVs and Chats. */
export const projectDelete = defineCommand({
  name: "project.delete",
  aggregate: projectAggregate,
  input: z.strictObject({ projectId: z.uuid() }),
  coach: { tool: "never" },
  locate: (input) => [input.projectId],
  run(slice, input, ctx) {
    const row = live(slice.get(input.projectId))
    if (!row) return ok({ next: new Map(), result: null })
    return ok({ next: new Map([[row.id, { ...row, deletedAt: ctx.clock.now }]]), result: null })
  },
})

/** `on` names the state the person asked for, so a repeat from a second tab changes nothing. */
export const projectToggleItem = defineCommand({
  name: "project.toggle_item",
  aggregate: projectAggregate,
  input: z.strictObject({ projectId: z.uuid(), item: ProjectItem, on: z.boolean() }),
  coach: { tool: "never" },
  locate: (input) => [input.projectId],
  run(slice, input) {
    const row = live(slice.get(input.projectId))
    if (!row) return err({ code: "not_found" })
    const has = row.items.some((i) => i.id === input.item.id)
    if (has === input.on) return ok({ next: new Map(), result: null })
    if (input.on && row.items.length >= PROJECT_ITEMS_MAX)
      return err({ code: "forbidden", reason: "project_full" })
    const items = input.on
      ? [...row.items, input.item]
      : row.items.filter((i) => i.id !== input.item.id)
    return ok({ next: new Map([[row.id, { ...row, items }]]), result: null })
  },
})
