import { useQuery } from "@tanstack/react-query"
import { useRouterState } from "@tanstack/react-router"
import { Briefcase, FileText, type LucideIcon } from "lucide-react"
import type { FavoriteKind } from "../../domain/account/favorites.ts"
import { personFetch, personKey } from "../lib/session.ts"
import { HrefLink, navItemClass } from "./nav-item.tsx"

export type FavoriteView = {
  readonly targetId: string
  readonly kind: FavoriteKind
  readonly title: string
}

const KINDS: Record<FavoriteKind, { icon: LucideIcon; href: (targetId: string) => string }> = {
  paper: { icon: FileText, href: (id) => `/paper/${id}` },
  job: { icon: Briefcase, href: (id) => `/apply/${id}` },
}

export const favoritesKey = (personId: string) => personKey(personId, "favorites")

export function useFavorites(personId: string): readonly FavoriteView[] {
  const { data } = useQuery({
    queryKey: favoritesKey(personId),
    queryFn: async () => {
      const res = await personFetch(personId, "/api/favorites")
      if (!res.ok) throw new Error(`/api/favorites ${res.status}`)
      return ((await res.json()) as { favorites: FavoriteView[] }).favorites
    },
  })
  return data ?? []
}

export function FavoriteList({ favorites }: { favorites: readonly FavoriteView[] }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return favorites.map((favorite) => {
    const { icon: Icon, href } = KINDS[favorite.kind]
    const to = href(favorite.targetId)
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
