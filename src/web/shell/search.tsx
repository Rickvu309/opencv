import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import { useRouter } from "@tanstack/react-router"
import { FileText, MessageCircle, Search } from "lucide-react"
import { useEffect, useState, useSyncExternalStore } from "react"
import type { UserId } from "../../domain/ids.ts"
import { useChats } from "../features/coach/api.ts"
import { usePapers } from "../features/paper/library.tsx"
import { matchesSearch } from "../features/paper/search.tsx"
import { cx } from "../ui/cx.ts"

let open = false
const listeners = new Set<() => void>()
function setOpen(next: boolean) {
  open = next
  for (const fn of listeners) fn()
}
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Opens Search from the sidebar's search button. ⌘K and Ctrl+K open it too. */
export const openSearch = () => setOpen(true)

type Hit = { key: string; kind: "cv" | "letter" | "chat"; title: string; href: string }

/** One field over the person's CVs and chats, by folded title so "Nguyen" finds "Nguyễn". */
export function SearchDialog({ userId }: { userId: string }) {
  const isOpen = useSyncExternalStore(subscribe, () => open)
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const papers = usePapers(userId as UserId)
  const chats = useChats(isOpen)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen(!open)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const hits: Hit[] = [
    ...(papers.data ?? [])
      .filter((p) => matchesSearch(p.title, query))
      .map(
        (p): Hit => ({
          key: p.id,
          kind: p.kind === "letter" ? "letter" : "cv",
          title: p.title,
          href: `/cvs/${p.id}`,
        }),
      ),
    ...(chats.data ?? [])
      .filter((c) => matchesSearch(c.title, query))
      .map((c): Hit => ({ key: c.id, kind: "chat", title: c.title, href: `/chats/${c.id}` })),
  ].slice(0, 12)
  const current = Math.min(active, Math.max(hits.length - 1, 0))

  const go = (hit: Hit | undefined) => {
    if (!hit) return
    setOpen(false)
    void router.navigate({ href: hit.href })
  }

  return (
    <BaseDialog.Root
      open={isOpen}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setQuery("")
          setActive(0)
        }
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-scrim/40 transition-opacity duration-150 ease-micro data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <BaseDialog.Popup className="fixed top-[18vh] left-1/2 z-50 w-[560px] max-w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-14 border border-line bg-card shadow-dialog outline-none transition-[opacity,scale] duration-150 ease-micro data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
          <BaseDialog.Title className="sr-only">
            <Trans>Search</Trans>
          </BaseDialog.Title>
          <div className="flex h-12 items-center gap-2.5 border-b border-rule px-4">
            <Search aria-hidden size={16} strokeWidth={1.75} className="text-ink-muted" />
            <input
              autoFocus
              value={query}
              role="combobox"
              aria-expanded
              aria-controls="search-hits"
              aria-activedescendant={hits[current] ? `hit-${hits[current].key}` : undefined}
              placeholder={t`Search CVs and chats`}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault()
                  setActive((current + 1) % Math.max(hits.length, 1))
                } else if (e.key === "ArrowUp") {
                  e.preventDefault()
                  setActive((current - 1 + hits.length) % Math.max(hits.length, 1))
                } else if (e.key === "Enter") {
                  e.preventDefault()
                  go(hits[current])
                }
              }}
              className="h-full flex-1 bg-transparent text-15 text-ink outline-none placeholder:text-ink-muted"
            />
          </div>
          <ul
            id="search-hits"
            role="listbox"
            aria-label={t`Results`}
            className="max-h-80 overflow-y-auto p-1.5"
          >
            {hits.length === 0 ? (
              <li className="px-3 py-6 text-center text-14 text-ink-muted">
                <Trans>Nothing matches “{query}”.</Trans>
              </li>
            ) : (
              hits.map((hit, i) => {
                const Icon = hit.kind === "chat" ? MessageCircle : FileText
                return (
                  <li
                    key={hit.key}
                    id={`hit-${hit.key}`}
                    role="option"
                    aria-selected={i === current}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(hit)}
                    className={cx(
                      "flex h-9 cursor-default items-center gap-2.5 rounded-8 px-2.5 text-14 text-ink",
                      i === current && "bg-chip",
                    )}
                  >
                    <Icon
                      aria-hidden
                      size={16}
                      strokeWidth={1.75}
                      className="shrink-0 text-ink-meta"
                    />
                    <span className="truncate">{hit.title}</span>
                    <span className="ml-auto shrink-0 text-12 text-ink-muted">
                      {hit.kind === "cv" ? t`CV` : hit.kind === "letter" ? t`Letter` : t`Chat`}
                    </span>
                  </li>
                )
              })
            )}
          </ul>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
