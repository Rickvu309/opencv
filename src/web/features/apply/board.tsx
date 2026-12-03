import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useRef, useState } from "react"
import type { Board, BoardCard } from "../../../domain/apply/job.ts"
import { columnsOf, defaultExpanded } from "../../../domain/apply/order.ts"
import {
  type BoardSync,
  appliedSnapshot,
  decideSnapshot,
  startSync,
} from "../../../domain/apply/snapshot.ts"
import {
  STAGE,
  STAGES,
  type StageId,
  StageId as StageIdSchema,
} from "../../../domain/apply/stages.ts"
import { type Clock, DEFAULT_ZONE, type Zone, clockAt, systemClock } from "../../../domain/time.ts"
import { apiFetch, postJson } from "../../lib/session.ts"
import { COMMAND_SCOPE } from "../../lib/use-command.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { QuietMovesBanner } from "./banner.tsx"
import { CollapsedColumn } from "./collapsed-column.tsx"
import { Column } from "./column.tsx"

export const BOARD_KEY = ["board"] as const
const NO_CARDS: readonly BoardCard[] = []

/**
 * `board.read` through the snap-back rule: a snapshot older than the floor, or one that
 * lands while a command is pending, keeps the cached board.
 */
function useBoard() {
  const client = useQueryClient()
  const sync = useRef<BoardSync | null>(null)
  return useQuery({
    queryKey: BOARD_KEY,
    queryFn: async () => {
      const res = await apiFetch("/api/reads/board.read", { method: "POST", body: "{}" })
      if (!res.ok) throw new Error(`board.read ${res.status}`)
      const board = (await res.json()) as Board
      const cached = client.getQueryData<Board>(BOARD_KEY)
      const pending = client.isMutating({
        predicate: (m) => m.options.scope?.id === COMMAND_SCOPE.id,
      })
      const state = { ...(sync.current ?? startSync(cached?.version ?? board.version)), pending }
      if (cached && !decideSnapshot(state, board).apply) return cached
      sync.current = appliedSnapshot(state, board.version)
      return board
    },
  })
}

/** Ticks each minute, so "Closes in" drops at local midnight without a reload. */
function useClock(zone: Zone): Clock {
  const [now, setNow] = useState(() => systemClock().now)
  useEffect(() => {
    const tick = () => setNow(systemClock().now)
    const timer = window.setInterval(tick, 60_000)
    window.addEventListener("focus", tick)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", tick)
    }
  }, [])
  return useMemo(() => clockAt(now, zone), [now, zone])
}

const COLUMNS_KEY = "opencv.apply.columns"

function storedColumns(): StageId[] | null {
  try {
    const parsed = StageIdSchema.array().safeParse(
      JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "null"),
    )
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function storeColumns(stages: readonly StageId[]) {
  try {
    localStorage.setItem(COLUMNS_KEY, JSON.stringify(stages))
  } catch {
    // Private windows can refuse storage; the board still works with the default columns.
  }
}

/** W5.1 to W5.21: six stage columns, opened and folded per person, from real jobs. */
export function ApplyBoard() {
  const board = useBoard()
  const clock = useClock((board.data?.zone as Zone | undefined) ?? DEFAULT_ZONE)
  const [chosen, setChosen] = useState<StageId[] | null>(storedColumns)
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set())

  const cards = board.data?.cards ?? NO_CARDS
  const columns = useMemo(() => columnsOf(cards, clock), [cards, clock])
  const expanded = new Set(chosen ?? defaultExpanded(cards, clock))
  const moves = (board.data?.quietMoves ?? []).filter((m) => !seen.has(m.receiptId))

  const setExpanded = (stage: StageId, open: boolean) => {
    const next = STAGES.map((s) => s.id).filter((id) => (id === stage ? open : expanded.has(id)))
    setChosen(next)
    storeColumns(next)
  }
  const markSeen = () => {
    setSeen(new Set([...seen, ...moves.map((m) => m.receiptId)]))
    void postJson("/api/board/seen", { receiptIds: moves.map((m) => m.receiptId) })
  }

  return (
    <MainPanel title="Apply">
      {board.isError ? (
        <PanelEmpty>Your board didn't load. Reload the page to try again.</PanelEmpty>
      ) : board.isPending ? null : (
        <>
          {moves.length > 0 && (
            <QuietMovesBanner
              count={moves.length}
              onSee={() => {
                setExpanded(STAGE.not_now, true)
                markSeen()
              }}
              onDismiss={markSeen}
            />
          )}
          <div className="mx-auto flex w-max items-start gap-3.5 px-6 py-3">
            {STAGES.map(({ id }) =>
              expanded.has(id) ? (
                <Column
                  key={id}
                  stage={id}
                  cards={columns[id]}
                  clock={clock}
                  onCollapse={() => setExpanded(id, false)}
                />
              ) : (
                <CollapsedColumn
                  key={id}
                  stage={id}
                  count={columns[id].length}
                  onExpand={() => setExpanded(id, true)}
                />
              ),
            )}
          </div>
        </>
      )}
    </MainPanel>
  )
}
