import { createContext, useContext } from "react"
import type { BoardCard } from "../../../domain/apply/job.ts"
import { STAGE_IDS, type StageId } from "../../../domain/apply/stages.ts"
import type { Clock } from "../../../domain/time.ts"

/** What the board shows, for the parts that lie over it: the same cards and the same clock. */
export type BoardView = {
  readonly cards: readonly BoardCard[]
  readonly clock: Clock
  readonly status: "pending" | "error" | "success"
}
export const BoardViewContext = createContext<BoardView | null>(null)

/** How many jobs each stage holds, unfiltered, for the Move to sheet. */
export function useStageCounts(): Record<StageId, number> {
  const cards = useContext(BoardViewContext)?.cards ?? []
  const counts = Object.fromEntries(STAGE_IDS.map((id) => [id, 0])) as Record<StageId, number>
  for (const card of cards) counts[card.stage] += 1
  return counts
}
