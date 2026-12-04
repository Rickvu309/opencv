import { plural, t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { CircleX, Search } from "lucide-react"
import { useState } from "react"
import { foldForSearch } from "../../../domain/text.ts"
import { Button, IconButton } from "../../ui/button.tsx"
import { Input } from "../../ui/input.tsx"

/** Vietnamese-folded title match, so "Nguyen" finds "Nguyễn". */
export function matchesSearch(title: string, query: string): boolean {
  const needle = foldForSearch(query.trim())
  return needle === "" || foldForSearch(title).includes(needle)
}

/** Folded into an icon until the person opens it or a search is active. */
export function PaperSearch({
  value,
  onChange,
}: {
  value: string
  onChange: (next: string) => void
}) {
  const [open, setOpen] = useState(value !== "")
  if (!open && value === "") {
    return (
      <IconButton
        label={t`Search papers`}
        icon={<Search size={16} strokeWidth={1.75} aria-hidden />}
        onClick={() => setOpen(true)}
      />
    )
  }
  return (
    <div className="relative flex items-center">
      <Search
        size={16}
        strokeWidth={1.75}
        aria-hidden
        className="pointer-events-none absolute left-2.5 text-ink-muted"
      />
      <Input
        size="sm"
        type="search"
        aria-label={t`Search papers`}
        placeholder={t`Search`}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return
          onChange("")
          setOpen(false)
        }}
        onBlur={() => {
          if (value === "") setOpen(false)
        }}
        className="w-56 pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {value !== "" && (
        <button
          type="button"
          aria-label={t`Clear search`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChange("")}
          className="absolute right-2 flex text-ink-muted transition-colors duration-150 ease-micro hover:text-ink"
        >
          <CircleX size={16} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    </div>
  )
}

export function ResultCount({ count, query }: { count: number; query: string }) {
  return (
    <p className="text-12 text-ink-muted" aria-live="polite">
      {plural(count, { one: "# result", other: "# results" })} <Trans>for “{query.trim()}”</Trans>
    </p>
  )
}

/** W3.4: a lost page with a question mark. */
export function NoResults({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 py-24 text-center" aria-live="polite">
      <div
        aria-hidden
        className="mb-3 flex h-[74px] w-[56px] items-center justify-center rounded-6 border border-line bg-card text-[22px] font-bold text-[#c4c4c8] shadow-card"
      >
        ?
      </div>
      <p className="text-15 font-semibold text-ink">
        <Trans>No results for “{query.trim()}”</Trans>
      </p>
      <p className="text-13 text-ink-secondary">
        <Trans>Try another word, or clear the search.</Trans>
      </p>
      <Button variant="text" size="sm" className="mt-1" onClick={onClear}>
        <Trans>Clear</Trans>
      </Button>
    </div>
  )
}
