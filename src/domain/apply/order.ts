import { type Clock, type Instant, type LocalDate, compareInstants, localDateOf } from "../time.ts"
import type { BoardCard } from "./job.ts"
import { DEFAULT_STAGE, STAGE, STAGES, type StageId, stageSpec } from "./stages.ts"

/** The next interview round still ahead, by start time. */
export function nextRound(card: BoardCard, now: Instant): BoardCard["rounds"][number] | null {
  let next: BoardCard["rounds"][number] | null = null
  for (const round of card.rounds) {
    if (!round.startsAt || compareInstants(round.startsAt, now) < 0) continue
    if (!next?.startsAt || compareInstants(round.startsAt, next.startsAt) < 0) next = round
  }
  return next
}

/** The date that says when this job needs the person next, from its stage's `datedBy`. */
export function datedItem(card: BoardCard, clock: Clock): LocalDate | null {
  switch (stageSpec(card.stage).datedBy) {
    case "deadline":
      return card.deadline
    case "follow_up":
      return card.followUpOn
    case "reply_by":
      return card.replyBy
    case "next_round": {
      const startsAt = nextRound(card, clock.now)?.startsAt
      return startsAt ? localDateOf(startsAt, clock.zone) : null
    }
    case null:
      return null
  }
}

function sortKey(card: BoardCard, clock: Clock): string | null {
  if (card.stage === STAGE.interview) return nextRound(card, clock.now)?.startsAt ?? null
  return datedItem(card, clock)
}

const desc = (a: string | null, b: string | null) => (a === b ? 0 : (b ?? "") < (a ?? "") ? -1 : 1)

/**
 * "Needs you next": the earliest dated item first, then the latest activity, then the
 * highest job number. Not now and Closed show the most recent arrivals first.
 */
export function compareCards(a: BoardCard, b: BoardCard, clock: Clock): number {
  const since = (c: BoardCard) =>
    c.stage === STAGE.not_now ? c.notNowSince : c.stage === STAGE.closed ? c.closedOn : undefined
  const sa = since(a)
  if (sa !== undefined) {
    const bySince = desc(sa, since(b) ?? null)
    if (bySince !== 0) return bySince
  } else {
    const ka = sortKey(a, clock)
    const kb = sortKey(b, clock)
    if (ka !== kb) {
      if (ka === null) return 1
      if (kb === null) return -1
      return ka < kb ? -1 : 1
    }
  }
  return desc(a.lastActivityAt, b.lastActivityAt) || b.number - a.number
}

export type Columns = Readonly<Record<StageId, readonly BoardCard[]>>

export function columnsOf(cards: readonly BoardCard[], clock: Clock): Columns {
  const columns = Object.fromEntries(STAGES.map((s) => [s.id, [] as BoardCard[]])) as Record<
    StageId,
    BoardCard[]
  >
  for (const card of cards) columns[card.stage].push(card)
  for (const column of Object.values(columns)) column.sort((a, b) => compareCards(a, b, clock))
  return columns
}

/**
 * Maybe? plus the stage holding the soonest dated item, where an overdue item counts as
 * today. Ties go to the stage further along.
 */
export function defaultExpanded(cards: readonly BoardCard[], clock: Clock): StageId[] {
  let best: { date: LocalDate; stage: StageId } | null = null
  for (const card of cards) {
    if (card.stage === DEFAULT_STAGE) continue
    const date = datedItem(card, clock)
    if (!date) continue
    const due = date < clock.today ? clock.today : date
    if (!best || due < best.date || (due === best.date && rank(card.stage) > rank(best.stage))) {
      best = { date: due, stage: card.stage }
    }
  }
  return best ? [DEFAULT_STAGE, best.stage] : [DEFAULT_STAGE]
}

const rank = (stage: StageId) => STAGES.findIndex((s) => s.id === stage)
