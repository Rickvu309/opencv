import { useRouterState } from "@tanstack/react-router"
import { Briefcase, FileText, type LucideIcon } from "lucide-react"
import type { FavoriteKind } from "../../domain/account/favorites.ts"
import { type DataKey, usePersonQuery } from "../lib/person-query.ts"
import { HrefLink, navItemClass } from "./nav-item.tsx"

export type FavoriteView = {
  readonly targetId: string
  readonly kind: FavoriteKind
  readonly title: string
  /** A job's number, which its page is addressed by. Null for a paper. */
  readonly number: number | null
}

const KINDS: Record<FavoriteKind, { icon: LucideIcon; href: (f: FavoriteView) => string }> = {
  paper: { icon: FileText, href: (f) => `/paper/${f.targetId}` },
  job: { icon: Briefcase, href: (f) => `/apply/${f.number}` },
}

export const FAVORITES: DataKey = ["favorites"]

export function useFavorites(personId: string): readonly FavoriteView[] {
  const { data } = usePersonQuery(personId, FAVORITES, async (request) => {
    const res = await request("/api/favorites")
    if (!res.ok) throw new Error(`/api/favorites ${res.status}`)
    return ((await res.json()) as { favorites: FavoriteView[] }).favorites
  })
  return data ?? []
}

export function FavoriteList({ favorites }: { favorites: readonly FavoriteView[] }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return favorites.map((favorite) => {
    const { icon: Icon, href } = KINDS[favorite.kind]
    const to = href(favorite)
    return (
      <HrefLink
        key={favorite.targetId}
        href={to}
        data-kind={favorite.kind}
        aria-current={pathname === to ? "page" : undefined}
        className={navItemClass}
      >
        <Icon size={16} strokeWidth={1.5} aria-hidden />
        <span className="truncate">{favorite.title}</span>
      </HrefLink>
    )
  })
}
