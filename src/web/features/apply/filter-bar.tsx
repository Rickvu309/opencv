import { ChevronDown, ListFilter } from "lucide-react"
import type { BoardFilter } from "../../../domain/apply/filter.ts"
import { FILTERS } from "../../i18n/apply.ts"
import { IconButton } from "../../ui/button.tsx"
import { Chip } from "../../ui/chip.tsx"
import { cx } from "../../ui/cx.ts"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu.tsx"

export function FilterButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <IconButton
      label={FILTERS.show}
      aria-pressed={open}
      onClick={onToggle}
      icon={<ListFilter aria-hidden className="size-4" />}
      className={cx(open && "bg-selected text-ink")}
    />
  )
}

/**
 * W5.9's chips. They live in the URL, so a reload or a shared link keeps them, and each one
 * narrows the board further.
 */
export function FilterBar({
  filter,
  companies,
  count,
  onChange,
}: {
  filter: BoardFilter
  companies: readonly string[]
  count: number
  onChange: (next: BoardFilter) => void
}) {
  const toggle = (chip: "deadline" | "cv" | "quiet") =>
    onChange({ ...filter, [chip]: filter[chip] ? undefined : true })
  const filtering = Boolean(filter.deadline || filter.company || filter.cv || filter.quiet)

  return (
    <div
      role="toolbar"
      aria-label={FILTERS.label}
      className="flex min-h-12 flex-wrap items-center gap-2 border-b border-rule px-4 py-2"
    >
      <Chip active={Boolean(filter.deadline)} onClick={() => toggle("deadline")}>
        {FILTERS.deadline}
      </Chip>
      <Menu>
        <MenuTrigger
          className={cx(
            "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-13 font-medium whitespace-nowrap",
            "transition-colors duration-150 ease-micro",
            filter.company
              ? "bg-action text-ink-on-dark hover:bg-action-hover"
              : "border border-line bg-card text-ink-secondary hover:bg-chip hover:text-ink data-popup-open:bg-chip",
          )}
        >
          {filter.company ?? FILTERS.company}
          <ChevronDown aria-hidden className="size-3.5" />
        </MenuTrigger>
        <MenuPopup className="max-h-72 overflow-y-auto">
          {filter.company && (
            <MenuItem onClick={() => onChange({ ...filter, company: undefined })}>
              {FILTERS.allCompanies}
            </MenuItem>
          )}
          {companies.map((company) => (
            <MenuItem key={company} onClick={() => onChange({ ...filter, company })}>
              {company}
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
      <Chip active={Boolean(filter.cv)} onClick={() => toggle("cv")}>
        {FILTERS.cv}
      </Chip>
      <Chip active={Boolean(filter.quiet)} onClick={() => toggle("quiet")}>
        {FILTERS.quiet}
      </Chip>
      {filtering && (
        <div className="ml-auto flex items-center gap-3">
          <p role="status" className="text-13 text-ink-muted tabular-nums">
            {FILTERS.count(count)}
          </p>
          <button
            type="button"
            onClick={() => onChange({})}
            className="rounded-6 px-1.5 py-1 text-13 font-medium text-ink-secondary hover:bg-chip hover:text-ink"
          >
            {FILTERS.clear}
          </button>
        </div>
      )}
    </div>
  )
}
