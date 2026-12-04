import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Copy, Download, Ellipsis, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react"
import type { PaperKind } from "../../../domain/paper/templates.ts"
import { HrefLink } from "../../shell/nav-item.tsx"
import { IconButton } from "../../ui/button.tsx"
import { cx } from "../../ui/cx.ts"
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../ui/menu.tsx"
import { RenameInput } from "./rename.tsx"
import "../../ui/fonts/faces.css"
import "./templates/sheet.css"
import "./templates/classic.css"
import "./templates/modern.css"
import "./templates/compact.css"
import { shortDate } from "../../i18n/format.ts"

/** One card of GET /api/papers. */
export type PaperCardView = {
  readonly id: string
  readonly kind: PaperKind
  readonly title: string
  readonly version: number
  readonly updatedAt: string
  readonly thumbnail: string
}

/** On phones the box takes its grid column and keeps the A4 shape. */
const thumbBox =
  "h-[281px] w-[199px] shrink-0 overflow-hidden rounded-6 max-sm:@container max-sm:aspect-[794/1123] max-sm:h-auto max-sm:w-full"

/** The server's escaped page HTML, styled by the Template CSS. */
export function PaperSheet({ html, className }: { html: string; className?: string }) {
  // The server escapes every text node and attribute value.
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

/** Page 1 at a quarter scale, as W3.2 draws it. */
export function PaperThumbnail({ html }: { html: string }) {
  return (
    <div
      aria-hidden
      className={cx(
        thumbBox,
        "bg-card shadow-[0_1px_2px_rgb(0_0_0/0.06),0_10px_28px_rgb(0_0_0/0.06)]",
        "transition-shadow duration-150 ease-micro group-hover:shadow-[0_1px_2px_rgb(0_0_0/0.08),0_12px_32px_rgb(0_0_0/0.1)]",
      )}
    >
      <PaperSheet
        html={html}
        // A phone column is narrower than 199 px, so the page scales to the box's width there:
        // tan(atan2(width, 794px)) is that width over 794 as a plain number.
        className="pointer-events-none w-[794px] origin-top-left scale-25 select-none max-sm:[scale:tan(atan2(100cqw,794px))]"
      />
    </div>
  )
}

export function NewPaperTile({ onCreate, busy }: { onCreate: () => void; busy: boolean }) {
  return (
    <li className="flex flex-col gap-2.5">
      <button
        type="button"
        onClick={onCreate}
        disabled={busy}
        className={cx(
          thumbBox,
          "flex flex-col items-center justify-center gap-2 border border-dashed border-line-strong text-ink-secondary",
          "transition-[background-color,color,scale] duration-150 ease-micro hover:bg-card hover:text-ink active:scale-[0.98]",
          "motion-reduce:transition-none disabled:opacity-60",
        )}
      >
        <Plus size={20} strokeWidth={1.75} aria-hidden />
        <span className="text-13 font-medium">
          <Trans>New paper</Trans>
        </span>
      </button>
    </li>
  )
}

export type CardActions = {
  open: (id: string) => void
  startRename: (id: string) => void
  /** `null` ends renaming with the title unchanged. */
  rename: (id: string, title: string | null) => void
  duplicate: (id: string) => void
  askDelete: (card: PaperCardView) => void
  download: (card: PaperCardView) => void
}

export function PaperCard({
  card,
  renaming,
  actions,
  now,
}: {
  card: PaperCardView
  renaming: boolean
  actions: CardActions
  now: Date
}) {
  const icon = (Icon: typeof Pencil) => <Icon size={16} strokeWidth={1.75} aria-hidden />
  return (
    <li
      className="group relative flex w-[199px] flex-col gap-2.5 max-sm:w-auto max-sm:min-w-0"
      data-paper-id={card.id}
    >
      <HrefLink
        href={`/paper/${card.id}`}
        aria-label={card.title}
        className="rounded-6 outline-none focus-visible:ring-3 focus-visible:ring-focus/40"
      >
        <PaperThumbnail html={card.thumbnail} />
      </HrefLink>
      <Menu>
        <MenuTrigger
          render={
            <IconButton
              label={t`More for ${card.title}`}
              icon={icon(Ellipsis)}
              className={cx(
                "absolute top-2 right-2 bg-card shadow-card opacity-0 transition-opacity duration-150 ease-micro",
                "group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100",
                // A finger cannot hover, so touch screens always show the card's menu.
                "max-sm:size-9 [@media(hover:none)]:opacity-100",
              )}
            />
          }
        />
        <MenuPopup align="end">
          <MenuItem icon={icon(ExternalLink)} shortcut="↵" onClick={() => actions.open(card.id)}>
            <Trans>Open</Trans>
          </MenuItem>
          <MenuItem icon={icon(Pencil)} onClick={() => actions.startRename(card.id)}>
            <Trans>Rename</Trans>
          </MenuItem>
          <MenuItem icon={icon(Copy)} onClick={() => actions.duplicate(card.id)}>
            <Trans>Duplicate</Trans>
          </MenuItem>
          <MenuItem icon={icon(Download)} onClick={() => actions.download(card)}>
            <Trans>Download PDF</Trans>
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={icon(Trash2)} onClick={() => actions.askDelete(card)}>
            <Trans>Delete</Trans>
          </MenuItem>
        </MenuPopup>
      </Menu>
      <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
        {renaming ? (
          <RenameInput title={card.title} onDone={(next) => actions.rename(card.id, next)} />
        ) : (
          <p className="truncate text-13 font-medium text-ink max-sm:text-15" title={card.title}>
            {card.title}
          </p>
        )}
        <p className="text-12 text-ink-muted max-sm:text-13">
          <time dateTime={card.updatedAt}>{relativeTime(new Date(card.updatedAt), now)}</time>
        </p>
      </div>
    </li>
  )
}

const DAY = 24 * 60 * 60_000

/** "Just now", "12m ago", "2h ago", "Yesterday", "Oct 14", or "Oct 14, 2025". */
export function relativeTime(then: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000)
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (minutes < 1) return t`Just now`
  if (minutes < 60) return t`${minutes}m ago`
  if (then.getTime() >= startOfToday) return t`${Math.floor(minutes / 60)}h ago`
  if (then.getTime() >= startOfToday - DAY) return t`Yesterday`
  const sameYear = then.getFullYear() === now.getFullYear()
  return shortDate(
    { year: then.getFullYear(), month: then.getMonth() + 1, day: then.getDate() },
    !sameYear,
  )
}
