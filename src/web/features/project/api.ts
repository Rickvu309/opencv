import type { ProjectItemKind } from "../../../domain/project/project.ts"
import { type DataKey, usePersonQuery } from "../../lib/person-query.ts"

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

export const PROJECTS: DataKey = ["projects"]

/** The person's Projects, oldest first as the sidebar lists them. */
export function useProjects(personId: string) {
  return usePersonQuery(personId, PROJECTS, async (request) => {
    const res = await request("/api/projects")
    if (!res.ok) throw new Error(`/api/projects ${res.status}`)
    return ((await res.json()) as { projects: ProjectView[] }).projects
  })
}
