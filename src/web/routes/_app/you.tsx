import { t } from "@lingui/core/macro"
import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router"
import { ChevronRight, Folder, LayoutTemplate, MessageCircle, Plus } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import { systemClock } from "../../../domain/time.ts"
import { type ChatSummary, useChats } from "../../features/coach/api.ts"
import { PROJECTS, type ProjectView, useProjects } from "../../features/project/api.ts"
import { ProjectNameDialog } from "../../features/project/project-name-dialog.tsx"
import { usePersonCache } from "../../lib/person-query.ts"
import { useCommand } from "../../lib/use-command.ts"
import { toast } from "../../ui/toast.tsx"
import { browserZone, chatTime } from "../../i18n/coach.ts"
import { useCompact } from "../../lib/compact.ts"
import { titled } from "../../lib/page-title.ts"
import { FavoriteList, type FavoriteView, useFavorites } from "../../shell/favorites.tsx"
import { navItemClass } from "../../shell/nav-item.tsx"
import { SETTINGS_SECTIONS } from "../../shell/settings-nav.tsx"
import { initials } from "../../shell/sidebar.tsx"

const RECENT_CHATS = 5

/** The phone You tab: the person, their favorites, recent chats and every Settings page. */
export const Route = createFileRoute("/_app/you")({
  head: titled(() => t`You`),
  component: YouRoute,
})

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="px-3">
      <h2 className="mx-1 mt-5 mb-1 text-12 font-medium text-ink-muted">{label}</h2>
      <div className="flex flex-col rounded-14 border-[0.5px] border-line bg-card p-1">
        {children}
      </div>
    </section>
  )
}

function YouRoute() {
  const { me } = Route.useRouteContext()
  const compact = useCompact()
  const favorites = useFavorites(me.id)
  const chats = useChats(compact)
  const projects = useProjects(me.id)
  const router = useRouter()
  // Desktop reaches all of this from the sidebar, so the page is a phone's only.
  useEffect(() => {
    if (!compact) void router.navigate({ href: me.startPath, replace: true })
  }, [compact, me.startPath, router])
  if (!compact) return null
  const recent = (chats.data ?? []).slice(0, RECENT_CHATS)
  return (
    <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface pt-[env(safe-area-inset-top,0px)] pb-6">
      <header className="flex items-center gap-3 px-4 pt-4 pb-1">
        <span
          aria-hidden
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-selected text-15 font-semibold text-ink"
        >
          {initials(me.name)}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-18 font-semibold text-ink">{me.name}</h1>
          <p className="truncate text-13 text-ink-muted">{me.email}</p>
        </div>
      </header>
      {/* The groups appear together once chats arrive, so no row moves under a thumb. */}
      {!chats.isPending && !projects.isPending && (
        <YouGroups
          personId={me.id}
          favorites={favorites}
          recent={recent}
          projects={projects.data ?? []}
        />
      )}
    </main>
  )
}

function YouGroups({
  personId,
  favorites,
  recent,
  projects,
}: {
  personId: string
  favorites: readonly FavoriteView[]
  recent: readonly ChatSummary[]
  projects: readonly ProjectView[]
}) {
  const now = systemClock().now
  const zone = browserZone()
  const navigate = useNavigate()
  const cache = usePersonCache(personId)
  const create = useCommand("project.create", { userId: personId as UserId })
  const [naming, setNaming] = useState(false)
  const newProject = async (name: string) => {
    setNaming(false)
    try {
      const made = await create.send({ name })
      await cache.invalidate(PROJECTS)
      const { projectId } = made.result as { projectId: string }
      void navigate({ to: "/projects/$id", params: { id: projectId } })
    } catch {
      toast(t`Couldn't make that project. Try again.`)
    }
  }
  return (
    <>
      <ProjectNameDialog
        open={naming}
        title={t`New project`}
        action={t`Create`}
        onClose={() => setNaming(false)}
        onSave={(name) => void newProject(name)}
      />
      <Group label={t`Your work`}>
        <Link to="/templates" className={navItemClass}>
          <LayoutTemplate size={16} strokeWidth={1.5} aria-hidden />
          <span className="min-w-0 flex-1 truncate">{t`Templates`}</span>
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden className="text-ink-muted" />
        </Link>
        {projects.map((project) => (
          <Link
            key={project.id}
            to="/projects/$id"
            params={{ id: project.id }}
            className={navItemClass}
          >
            <Folder size={16} strokeWidth={1.5} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{project.name}</span>
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden className="text-ink-muted" />
          </Link>
        ))}
        <button type="button" onClick={() => setNaming(true)} className={navItemClass}>
          <Plus size={16} strokeWidth={1.5} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-start">{t`New project`}</span>
        </button>
      </Group>
      {favorites.length > 0 && (
        <Group label={t`Favorites`}>
          <FavoriteList favorites={favorites} />
        </Group>
      )}
      {recent.length > 0 && (
        <Group label={t`Recent chats`}>
          {recent.map((chat) => (
            <Link
              key={chat.id}
              to="/chats/$chatId"
              params={{ chatId: chat.id }}
              className={navItemClass}
            >
              <MessageCircle size={16} strokeWidth={1.5} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{chat.title}</span>
              <span className="shrink-0 text-13 font-normal whitespace-nowrap text-ink-muted tabular-nums">
                {chatTime(chat.updatedAt, now, zone)}
              </span>
            </Link>
          ))}
        </Group>
      )}
      <Group label={t`Settings`}>
        {SETTINGS_SECTIONS.map(({ id, label, icon: Icon }) => (
          <Link key={id} to="/settings/$section" params={{ section: id }} className={navItemClass}>
            <Icon size={16} strokeWidth={1.5} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden className="text-ink-muted" />
          </Link>
        ))}
      </Group>
    </>
  )
}
