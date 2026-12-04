import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useRouter } from "@tanstack/react-router"
import { ArrowRight, ArrowUpRight, Clock3, Link2, MoreHorizontal, Pin, Trash2 } from "lucide-react"
import { type KeyboardEvent, createContext, useContext, useSyncExternalStore } from "react"
import type { BoardCard, CvChoice } from "../../../domain/apply/job.ts"
import type { CommandId, UserId } from "../../../domain/ids.ts"
import type { CommandName } from "../../../domain/registry.ts"
import { type CloseReason, STAGE, STAGES, type StageId } from "../../../domain/apply/stages.ts"
import { STAGE_LABELS } from "../../i18n/apply.ts"
import { useCompact } from "../../lib/compact.ts"
import { cx } from "../../ui/cx.ts"
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSubmenu,
  MenuSubmenuTrigger,
  MenuTrigger,
} from "../../ui/menu.tsx"
import { toast } from "../../ui/toast.tsx"
import { MoveSheet } from "./move-sheet.tsx"

/** A job command from the job page or a card, with what it changes on the card. */
export type JobEdit = {
  readonly commandId: CommandId
  readonly name: CommandName
  readonly input: { readonly jobId: string; readonly [field: string]: unknown }
  readonly card: Partial<BoardCard>
}

/** What a card can ask the board to do. Every move path ends in the board's one `move`. */
export type BoardActions = {
  /** The person whose board this is. Every read the board's parts make is theirs. */
  readonly personId: UserId
  move(card: BoardCard, to: StageId): void
  setReason(card: BoardCard, reason: CloseReason): void
  remove(card: BoardCard): void
  /** Sends a job command in the board's order. Resolves false when it failed. */
  edit(edit: JobEdit): Promise<boolean>
  linkCv(card: BoardCard, cv: CvChoice): void
}

export const BoardActionsContext = createContext<BoardActions | null>(null)

export function useBoardActions(): BoardActions {
  const actions = useContext(BoardActionsContext)
  if (!actions) throw new Error("useBoardActions outside the Apply board")
  return actions
}

export const jobPath = (card: Pick<BoardCard, "number">) => `/apply/${card.number}`

// Pinned jobs are view state on this device, like the open columns.
export type PinnedJob = Pick<BoardCard, "id" | "number" | "role" | "company">
const PINS_KEY = "opencv.apply.pins"
const pinListeners = new Set<() => void>()
let pinsCache: { raw: string | null; pins: readonly PinnedJob[] } = { raw: null, pins: [] }

function readPins(): readonly PinnedJob[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(PINS_KEY)
  } catch {
    return pinsCache.pins
  }
  if (raw === pinsCache.raw) return pinsCache.pins
  let pins: readonly PinnedJob[] = []
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]")
    if (Array.isArray(parsed)) pins = parsed as PinnedJob[]
  } catch {
    pins = []
  }
  pinsCache = { raw, pins }
  return pins
}

function togglePin(card: BoardCard) {
  const pins = readPins()
  const next = pins.some((p) => p.id === card.id)
    ? pins.filter((p) => p.id !== card.id)
    : [...pins, { id: card.id, number: card.number, role: card.role, company: card.company }]
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(next))
  } catch {
    // Storage refused, as in some private windows, so nothing is pinned.
    return
  }
  for (const listener of pinListeners) listener()
}

function subscribePins(listener: () => void) {
  pinListeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    pinListeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

/** The jobs pinned to the bottom bar. */
export function usePinnedJobs(): readonly PinnedJob[] {
  return useSyncExternalStore(subscribePins, readPins, () => [])
}

/**
 * A card's "…" menu (W5.8). `S` on a focused card opens it on Move to alone. On a phone the
 * button always shows, and Move to is a sheet in place of the submenu.
 */
export function CardMenu({
  card,
  corner,
  open,
  moveOnly,
  onOpenChange,
  onMoveOnly,
}: {
  card: BoardCard
  /** A card with a stamp keeps its top corner for the stamp. */
  corner: "top" | "bottom"
  open: boolean
  moveOnly: boolean
  onOpenChange: (open: boolean) => void
  /** Reopens the menu on Move to alone, which a phone shows as the sheet. */
  onMoveOnly: () => void
}) {
  const actions = useBoardActions()
  const compact = useCompact()
  const router = useRouter()
  const pinned = usePinnedJobs().some((p) => p.id === card.id)
  const targets = STAGES.filter((s) => s.id !== card.stage)
  const moveTo = (to: StageId) => {
    onOpenChange(false)
    actions.move(card, to)
  }
  // Digits pick a stage in board order, the same numbers the Move to rows show.
  const onDigit = (event: KeyboardEvent) => {
    const stage = STAGES[Number(event.key) - 1]
    if (!stage || stage.id === card.stage || event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault()
    moveTo(stage.id)
  }
  const stageItems = targets.map(({ id }) => (
    <MenuItem
      key={id}
      onClick={() => moveTo(id)}
      shortcut={String(STAGES.findIndex((s) => s.id === id) + 1)}
    >
      {STAGE_LABELS[id]}
    </MenuItem>
  ))

  return (
    <>
      <Menu open={open && !(compact && moveOnly)} onOpenChange={onOpenChange}>
        <MenuTrigger
          aria-label={t`Actions for ${card.role}`}
          className={cx(
            corner === "top" ? "top-3" : "bottom-3",
            "absolute right-3 flex size-7 items-center justify-center rounded-6 bg-card text-ink-secondary",
            "opacity-0 transition-opacity duration-150 ease-micro group-hover/card:opacity-100 group-focus-within/card:opacity-100",
            "hover:bg-chip focus-visible:opacity-100 data-popup-open:bg-chip data-popup-open:opacity-100",
            // Touch has no hover to reveal it, so a phone always shows it, with a 44 px target.
            "max-sm:opacity-100 max-sm:before:absolute max-sm:before:-inset-2 max-sm:active:bg-pressed",
          )}
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </MenuTrigger>
        <MenuPopup align="start" side="bottom" className="w-57" onKeyDown={onDigit}>
          {moveOnly ? (
            <>
              <p className="px-2 pt-1 pb-1.5 text-12 font-medium text-ink-muted">
                <Trans>Move to</Trans>
              </p>
              {stageItems}
            </>
          ) : (
            <>
              <MenuItem
                icon={<ArrowUpRight aria-hidden />}
                shortcut="↵"
                onClick={() => router.history.push(jobPath(card))}
              >
                <Trans>Open</Trans>
              </MenuItem>
              {compact ? (
                <MenuItem
                  icon={<ArrowRight aria-hidden />}
                  closeOnClick={false}
                  onClick={onMoveOnly}
                >
                  <Trans>Move to</Trans>
                </MenuItem>
              ) : (
                <MenuSubmenu>
                  <MenuSubmenuTrigger icon={<ArrowRight aria-hidden />}>
                    <Trans>Move to</Trans>
                  </MenuSubmenuTrigger>
                  <MenuPopup side="right" align="start" className="w-48" onKeyDown={onDigit}>
                    {stageItems}
                  </MenuPopup>
                </MenuSubmenu>
              )}
              <MenuItem icon={<Pin aria-hidden />} onClick={() => togglePin(card)}>
                {pinned ? t`Unpin from bottom bar` : t`Pin to bottom bar`}
              </MenuItem>
              <MenuItem
                icon={<Link2 aria-hidden />}
                onClick={() => {
                  const url = new URL(jobPath(card), window.location.origin).href
                  navigator.clipboard.writeText(url).then(
                    () => toast.success(t`Link copied`),
                    () => toast(t`Couldn’t copy the link.`),
                  )
                }}
              >
                <Trans>Copy link</Trans>
              </MenuItem>
              <MenuSeparator />
              {card.stage !== STAGE.not_now && (
                <MenuItem icon={<Clock3 aria-hidden />} onClick={() => moveTo(STAGE.not_now)}>
                  <Trans>Not now</Trans>
                </MenuItem>
              )}
              <MenuItem icon={<Trash2 aria-hidden />} onClick={() => actions.remove(card)}>
                <Trans>Delete</Trans>
              </MenuItem>
            </>
          )}
        </MenuPopup>
      </Menu>
      {compact && (
        <MoveSheet
          card={card}
          open={open && moveOnly}
          onOpenChange={onOpenChange}
          onMove={moveTo}
        />
      )}
    </>
  )
}
