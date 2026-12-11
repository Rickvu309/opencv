import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import {
  FileText,
  Folder,
  House,
  LayoutTemplate,
  Plus,
  Search,
  Settings,
  SquareKanban,
  SquarePen,
} from "lucide-react"
import { type ReactNode, useState } from "react"
import type { UserId } from "../../domain/ids.ts"
import { usePinnedJobs } from "../features/apply/card-menu.tsx"
import { Mark } from "../features/auth/layout.tsx"
import { useChats, useUsage } from "../features/coach/api.ts"
import { PROJECTS, useProjects } from "../features/project/api.ts"
import { ProjectNameDialog } from "../features/project/project-name-dialog.tsx"
import { usePersonCache } from "../lib/person-query.ts"
import { useCommand } from "../lib/use-command.ts"
import { toast } from "../ui/toast.tsx"
import { IconButton } from "../ui/button.tsx"
import { cx } from "../ui/cx.ts"
import { FavoriteList, type FavoriteView } from "./favorites.tsx"
import { HrefLink, navItemClass } from "./nav-item.tsx"
import { openSearch } from "./search.tsx"

/** How many recent chats the sidebar lists; older ones are a search away. */
const RECENT_CHATS = 12

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = words[0]?.[0] ?? ""
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : ""
  return (first + last).toUpperCase()
}

function Section({
  label,
  action,
  children,
}: {
  label: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={label} className="mt-5 flex flex-col gap-0.5">
      <div className="flex h-6 items-center justify-between pr-1 pl-2.5">
        <h2 className="text-12 font-medium text-ink-muted">{label}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

const headerButton = "size-7 rounded-6 text-ink-meta hover:bg-selected/60 hover:text-ink"

/**
 * The Dec 2026 sidebar: brand row, Home, My CVs, Templates, Apply, Projects, recent Chats,
 * Favorites, and the person.
 */
export function Sidebar({
  personId,
  name,
  favorites,
}: {
  personId: string
  name: string
  favorites: readonly FavoriteView[]
}) {
  const navigate = useNavigate()
  const cache = usePersonCache(personId)
  const projects = useProjects(personId)
  const createProject = useCommand("project.create", { userId: personId as UserId })
  const [naming, setNaming] = useState(false)
  const newProject = async (projectName: string) => {
    setNaming(false)
    try {
      const made = await createProject.send({ name: projectName })
      await cache.invalidate(PROJECTS)
      const { projectId } = made.result as { projectId: string }
      void navigate({ to: "/projects/$id", params: { id: projectId } })
    } catch {
      toast(t`Couldn't make that project. Try again.`)
    }
  }
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const chats = useChats()
  const usage = useUsage()
  const plan = usage.data?.plan === "pro" ? t`Pro` : t`Free`
  const recent = (chats.data ?? []).slice(0, RECENT_CHATS)
  const pinned = usePinnedJobs()
  // Jobs pinned from a card's menu sit with the favorites, once each.
  const kept = [
    ...favorites,
    ...pinned
      .filter((job) => !favorites.some((f) => f.targetId === job.id))
      .map(
        (job): FavoriteView => ({
          targetId: job.id,
          kind: "job",
          title: t`${job.role} at ${job.company}`,
          number: job.number,
        }),
      ),
  ]
  const newChat = () => void navigate({ to: "/home" })

  return (
    <nav
      aria-label={t`App`}
      className="flex h-full min-h-0 w-[260px] flex-col border-r border-rule bg-sidebar px-3 pt-4 pb-3"
    >
      <div className="flex h-8 shrink-0 items-center justify-between pr-1.5 pl-2.5">
        <span className="flex items-center gap-2">
          <Mark />
          <span className="text-15 font-semibold tracking-[-0.03em] text-ink">
            <Trans>opencv</Trans>
          </span>
        </span>
        <div className="flex items-center gap-1">
          <IconButton
            label={t`Search`}
            icon={<Search size={16} strokeWidth={1.75} />}
            onClick={openSearch}
            className={headerButton}
          />
          <IconButton
            label={t`New chat`}
            icon={<SquarePen size={16} strokeWidth={1.75} />}
            onClick={newChat}
            className={headerButton}
          />
        </div>
      </div>
      <div className="mt-[18px] flex flex-col gap-0.5">
        <Link to="/home" className={navRow}>
          <House size={16} strokeWidth={1.75} aria-hidden />
          <Trans>Home</Trans>
        </Link>
        <Link to="/cvs" className={navRow}>
          <FileText size={16} strokeWidth={1.75} aria-hidden />
          <Trans>My CVs</Trans>
        </Link>
        <Link to="/templates" className={navRow}>
          <LayoutTemplate size={16} strokeWidth={1.75} aria-hidden />
          <Trans>Templates</Trans>
        </Link>
        <Link to="/apply" className={navRow}>
          <SquareKanban size={16} strokeWidth={1.75} aria-hidden />
          <Trans>Apply</Trans>
        </Link>
      </div>
      <div className="-mx-3 min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        <Section
          label={t`Projects`}
          action={
            <IconButton
              label={t`New project`}
              icon={<Plus size={14} strokeWidth={1.75} />}
              onClick={() => setNaming(true)}
              className="size-6 rounded-6 text-ink-muted hover:bg-selected/60 hover:text-ink"
            />
          }
        >
          {(projects.data ?? []).map((project) => {
            const href = `/projects/${project.id}`
            return (
              <HrefLink
                key={project.id}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cx(navRow, "font-normal")}
              >
                <Folder size={16} strokeWidth={1.75} aria-hidden />
                <span className="truncate">{project.name}</span>
              </HrefLink>
            )
          })}
        </Section>
        <Section
          label={t`Chats`}
          action={
            <IconButton
              label={t`New chat`}
              icon={<Plus size={14} strokeWidth={1.75} />}
              onClick={newChat}
              className="size-6 rounded-6 text-ink-muted hover:bg-selected/60 hover:text-ink"
            />
          }
        >
          {recent.length === 0 && !chats.isPending ? (
            <p className="px-2.5 py-1 text-13 text-ink-muted">
              <Trans>Your chats show here.</Trans>
            </p>
          ) : (
            recent.map((chat) => {
              const href = `/chats/${chat.id}`
              return (
                <HrefLink
                  key={chat.id}
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  className={cx(navRow, "font-normal")}
                >
                  <span className="truncate">{chat.title}</span>
                </HrefLink>
              )
            })
          )}
        </Section>
        {kept.length > 0 && (
          <Section label={t`Favorites`}>
            <FavoriteList favorites={kept} />
          </Section>
        )}
      </div>
      <div className="flex h-11 shrink-0 items-center gap-2.5 pr-1 pl-2">
        <span
          aria-hidden
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-line bg-card text-11 font-semibold text-ink-secondary"
        >
          {initials(name)}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-13 font-medium text-ink">{name}</span>
          <span className="text-12 text-ink-muted">{plan}</span>
        </span>
        <Link
          to="/settings/$section"
          params={{ section: "preferences" }}
          aria-label={t`Settings`}
          className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-6 text-ink-meta transition-colors duration-150 ease-micro hover:bg-selected/60 hover:text-ink"
        >
          <Settings size={16} strokeWidth={1.75} aria-hidden />
        </Link>
      </div>
      <ProjectNameDialog
        open={naming}
        title={t`New project`}
        action={t`Create`}
        onClose={() => setNaming(false)}
        onSave={(projectName) => void newProject(projectName)}
      />
    </nav>
  )
}

/** A sidebar row: 32 high, 14 px label, a soft fill when current. */
const navRow = cx(
  navItemClass,
  "h-8 gap-2.5 rounded-8 px-2.5 text-14 text-ink",
  "aria-[current=page]:bg-selected/70 aria-[current=page]:font-medium",
)
