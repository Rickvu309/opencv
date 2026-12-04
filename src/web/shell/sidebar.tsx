import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Link, useNavigate } from "@tanstack/react-router"
import {
  ChevronDown,
  FileText,
  MessageCircle,
  Settings,
  SquareKanban,
  SquarePen,
} from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import { Mark } from "../features/auth/layout.tsx"
import { IconButton } from "../ui/button.tsx"
import { cx } from "../ui/cx.ts"
import { FavoriteList, type FavoriteView } from "./favorites.tsx"
import { navItemClass } from "./nav-item.tsx"

const COLLAPSED_KEY = "opencv.sidebar.collapsed"
type SectionId = "work" | "favorites"

function readCollapsed(): SectionId[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]")
    return Array.isArray(parsed)
      ? parsed.filter((id): id is SectionId => id === "work" || id === "favorites")
      : []
  } catch {
    return []
  }
}

function useSectionOpen(id: SectionId): [boolean, () => void] {
  const [open, setOpen] = useState(() => !readCollapsed().includes(id))
  const toggle = () => {
    const next = !open
    setOpen(next)
    const others = readCollapsed().filter((s) => s !== id)
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next ? others : [...others, id]))
    } catch {}
  }
  return [open, toggle]
}

function Section({ id, label, children }: { id: SectionId; label: string; children: ReactNode }) {
  const [open, toggle] = useSectionOpen(id)
  const listId = useId()
  return (
    <div className="mt-3 flex flex-col gap-px">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={toggle}
        className="flex h-6 w-fit items-center gap-1 rounded-6 px-2 text-12 font-medium text-ink-muted transition-colors duration-150 ease-micro hover:text-ink-secondary"
      >
        {label}
        <ChevronDown
          size={10}
          strokeWidth={2}
          aria-hidden
          className={cx(
            "transition-transform duration-150 ease-micro motion-reduce:transition-none",
            !open && "-rotate-90",
          )}
        />
      </button>
      <div id={listId} hidden={!open} className="flex flex-col gap-px">
        {children}
      </div>
    </div>
  )
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = words[0]?.[0] ?? ""
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : ""
  return (first + last).toUpperCase()
}

/** Section 0's sidebar: logo row, Coach, Your work, Favorites, and the person's footer. */
export function Sidebar({ name, favorites }: { name: string; favorites: readonly FavoriteView[] }) {
  const navigate = useNavigate()
  return (
    <nav
      aria-label={t`App`}
      className="flex h-full min-h-0 w-[244px] flex-col gap-px p-[10px] pb-3"
    >
      <div className="mb-1 flex h-9 shrink-0 items-center gap-2 pl-2">
        <Mark />
        <span className="text-14 font-semibold text-action">
          <Trans>opencv</Trans>
        </span>
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            label={t`New chat`}
            icon={<SquarePen size={14} strokeWidth={1.5} />}
            onClick={() => void navigate({ to: "/coach" })}
            className="rounded-full border border-line-soft bg-card shadow-card hover:bg-card"
          />
        </div>
      </div>
      <Link to="/coach" className={navItemClass}>
        <MessageCircle size={16} strokeWidth={1.5} aria-hidden />
        <Trans>Coach</Trans>
      </Link>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Section id="work" label={t`Your work`}>
          <Link to="/paper" className={navItemClass}>
            <FileText size={16} strokeWidth={1.5} aria-hidden />
            <Trans>Paper</Trans>
          </Link>
          <Link to="/apply" className={navItemClass}>
            <SquareKanban size={16} strokeWidth={1.5} aria-hidden />
            <Trans>Apply</Trans>
          </Link>
        </Section>
        {favorites.length > 0 && (
          <Section id="favorites" label={t`Favorites`}>
            <FavoriteList favorites={favorites} />
          </Section>
        )}
      </div>
      <div className="flex h-8 shrink-0 items-center gap-2 pl-2">
        <span
          aria-hidden
          className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-full bg-selected text-[7.5px] font-semibold text-ink"
        >
          {initials(name)}
        </span>
        <span className="min-w-0 truncate text-13 font-medium text-ink">{name}</span>
        <Link
          to="/settings/$section"
          params={{ section: "preferences" }}
          aria-label={t`Settings`}
          className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-6 text-ink-secondary transition-colors duration-150 ease-micro hover:bg-selected/60 hover:text-ink"
        >
          <Settings size={16} strokeWidth={1.5} aria-hidden />
        </Link>
      </div>
    </nav>
  )
}
