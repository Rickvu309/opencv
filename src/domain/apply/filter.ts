import { z } from "zod"
import { foldForSearch } from "../text.ts"
import { type Clock, daysBetween } from "../time.ts"
import type { BoardCard } from "./job.ts"
import { quietDays } from "./stamps.ts"
import {
  CLOSES_IN_DAYS,
  DEFAULT_STAGE,
  QUIET_STAMP_DAYS,
  STAGE,
  StageId,
  stageSpec,
} from "./stages.ts"

/**
 * The W5.9 filter chips as they sit in the URL. Each chip narrows the board, so chips
 * combine with AND. A malformed value is dropped rather than failing the page.
 */
export const BoardFilter = z.object({
  deadline: z.boolean().optional().catch(undefined),
  company: z.string().min(1).max(200).optional().catch(undefined),
  cv: z.boolean().optional().catch(undefined),
  quiet: z.boolean().optional().catch(undefined),
})
export type BoardFilter = z.infer<typeof BoardFilter>

/**
 * The Apply URL: the filter chips, and the stage a phone shows. Desktop shows every stage and
 * ignores `stage`. A missing or unknown stage reads as the stage the board opens on.
 */
export const ApplySearch = BoardFilter.extend({
  stage: StageId.optional().catch(undefined),
})
export type ApplySearch = z.infer<typeof ApplySearch>

export const shownStage = (search: ApplySearch): StageId => search.stage ?? DEFAULT_STAGE

export function isFiltering(filter: BoardFilter): boolean {
  return Boolean(filter.deadline || filter.company || filter.cv || filter.quiet)
}

/** The same window as the "Closes in" stamp: a Maybe? job due today through 7 days out. */
function closesSoon(card: BoardCard, clock: Clock): boolean {
  if (card.stage !== STAGE.maybe || !card.deadline) return false
  const days = daysBetween(clock.today, card.deadline)
  return days >= 0 && days <= CLOSES_IN_DAYS
}

/** A job not yet applied to, with no CV linked or with its CV deleted. */
function needsCv(card: BoardCard): boolean {
  return card.stage === STAGE.maybe && !(card.cv && "title" in card.cv)
}

function isQuiet(card: BoardCard, clock: Clock): boolean {
  return stageSpec(card.stage).quietTracked && quietDays(card, clock) >= QUIET_STAMP_DAYS
}

export function matchesFilter(card: BoardCard, filter: BoardFilter, clock: Clock): boolean {
  if (filter.deadline && !closesSoon(card, clock)) return false
  if (filter.company && foldForSearch(card.company) !== foldForSearch(filter.company)) return false
  if (filter.cv && !needsCv(card)) return false
  if (filter.quiet && !isQuiet(card, clock)) return false
  return true
}

export function filterCards(
  cards: readonly BoardCard[],
  filter: BoardFilter,
  clock: Clock,
): readonly BoardCard[] {
  return isFiltering(filter) ? cards.filter((card) => matchesFilter(card, filter, clock)) : cards
}

/** The companies on the board for the Company chip, each once, in name order. */
export function companiesOf(cards: readonly BoardCard[]): string[] {
  const byKey = new Map<string, string>()
  for (const card of cards) {
    const key = foldForSearch(card.company)
    if (key && !byKey.has(key)) byKey.set(key, card.company)
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b))
}
