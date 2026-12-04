import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { Outlet, getRouteApi, useMatch } from "@tanstack/react-router"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useHotkeys } from "react-hotkeys-hook"
import {
  type BoardFilter,
  companiesOf,
  filterCards,
  isFiltering,
  shownStage,
} from "../../../domain/apply/filter.ts"
import type { Board, BoardCard } from "../../../domain/apply/job.ts"
import { columnsOf, defaultExpanded } from "../../../domain/apply/order.ts"
import type { StageEntry } from "../../../domain/apply/reduce.ts"
import {
  type CloseReason,
  STAGE,
  STAGES,
  type StageId,
  StageId as StageIdSchema,
} from "../../../domain/apply/stages.ts"
import { type Actor, type CommandResponse, UNDO_COMMAND } from "../../../domain/change/index.ts"
import type { JobDraft } from "../../../domain/apply/commands/job-add.ts"
import type { CommandId, ReceiptId, UserId } from "../../../domain/ids.ts"
import { type Clock, DEFAULT_ZONE, type Zone, clockAt, systemClock } from "../../../domain/time.ts"
import { JOB_PAGE, STAGE_LABELS } from "../../i18n/apply.ts"
import { useCompact } from "../../lib/compact.ts"
import { type DataKey, usePersonCache, usePersonQuery } from "../../lib/person-query.ts"
import { onPersonChange, postJson } from "../../lib/session.ts"
import { COMMAND_SCOPE, CommandRefused, postCommand } from "../../lib/use-command.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { toast } from "../../ui/toast.tsx"
import { AddJob, type AddOutcome, type DuplicateJob } from "./add-job.tsx"
import { QuietMovesBanner } from "./banner.tsx"
import {
  type AppliedDraft,
  type BoardCache,
  type BoardOp,
  acked,
  drain,
  failed,
  received,
  sent,
  shown,
  startCache,
  withDraft,
} from "./board-cache.ts"
import { BoardViewContext } from "./board-view.ts"
import { type BoardActions, BoardActionsContext } from "./card-menu.tsx"
import { FilterBar, FilterButton } from "./filter-bar.tsx"
import { JOB } from "./job-detail.tsx"
import { CollapsedColumn } from "./collapsed-column.tsx"
import { Column, type Landing } from "./column.tsx"
import { DeleteJobDialog } from "./delete-dialog.tsx"
import { useJobDrop } from "./drag.tsx"
import { OPEN_MOVE_TO } from "./job-card.tsx"
import { type Application, MarkAppliedDialog } from "./mark-applied-dialog.tsx"
import { useMoveAnnouncer } from "./move-announcer.tsx"
import { StagePager } from "./stage-pager.tsx"

const BOARD: DataKey = ["board"]
const NO_CARDS: readonly BoardCard[] = []
const appRoute = getRouteApi("/_app/apply")

// The cache outlives the board's mount, so a command still in flight after the person
// leaves Apply settles into the same cache they come back to. It belongs to one person: the
// next person's first snapshot must never meet the last person's floor.
const caches = new Map<UserId, BoardCache>()
const cacheOf = (userId: UserId) => caches.get(userId) ?? null
const keepCache = (userId: UserId, cache: BoardCache) => caches.set(userId, cache)

/** The person's last receipt from this board, which `Z` undoes, and what to say each way. */
type LastReceipt = {
  readonly receiptId: ReceiptId
  readonly undone: string
  readonly redone: string
}
const lastReceipts = new Map<UserId, LastReceipt>()

onPersonChange(() => {
  caches.clear()
  lastReceipts.clear()
})
const receiptOf = (receiptId: ReceiptId, what: "Move" | "Delete"): LastReceipt => ({
  receiptId,
  undone: `${what} undone.`,
  redone: `${what} redone.`,
})

const zoneOf = (board: Board | null | undefined) =>
  (board?.zone as Zone | undefined) ?? DEFAULT_ZONE

/** `board.read` through the snap-back rule in `board-cache.ts`. */
function useBoard(actor: Actor) {
  const entries = usePersonCache(actor.userId)
  return usePersonQuery(actor.userId, BOARD, async (request) => {
    const res = await request("/api/reads/board.read", { method: "POST", body: "{}" })
    if (!res.ok) throw new Error(`board.read ${res.status}`)
    const board = (await res.json()) as Board
    const cached = cacheOf(actor.userId)
    const next = drain(cached ? received(cached, board) : startCache(board))
    keepCache(actor.userId, next.cache)
    // A snapshot older than one already shown is dropped; fetch the current one.
    if (next.fetch) setTimeout(() => void entries.invalidate(BOARD), 0)
    return shown(next.cache, systemClock(zoneOf(board)), actor)
  })
}

type Sent = { ok: true; response: CommandResponse } | { ok: false; error: Error }

const commandOf = (op: BoardOp) => {
  switch (op.kind) {
    case "move":
      return { name: "job.move", input: { jobId: op.jobId, entry: op.entry } }
    case "add":
      return { name: "job.add", input: op.input }
    case "delete":
      return { name: "job.delete", input: { jobId: op.jobId } }
    case "undo":
      return { name: UNDO_COMMAND, input: { receiptId: op.receiptId } }
    case "edit":
      return { name: op.name, input: op.input }
  }
}

/**
 * Board commands in one mutation scope, in order. Each one lands in the cache before the
 * request leaves, an acknowledgement folds it into the confirmed board, and a failure drops
 * it, so the card goes back to where the server has it.
 */
function useBoardCommands(actor: Actor) {
  const entries = usePersonCache(actor.userId)
  const publish = useCallback(
    (cache: BoardCache) => {
      keepCache(actor.userId, cache)
      const clock = systemClock(zoneOf(cache.confirmed))
      entries.set<Board>(BOARD, () => shown(cache, clock, actor))
    },
    [entries, actor],
  )
  const mutation = useMutation({
    scope: COMMAND_SCOPE,
    retry: (failures, error) => !(error instanceof CommandRefused) && failures < 3,
    mutationFn: (op: BoardOp) => {
      const { name, input } = commandOf(op)
      return postCommand(name, { commandId: op.commandId, input })
    },
    onSuccess: (response, op) => {
      const cache = cacheOf(actor.userId)
      if (!cache) return
      const clock = systemClock(zoneOf(cache.confirmed))
      publish(acked(cache, op.commandId, response.board, clock, actor))
    },
    onError: (_error, op) => {
      const cache = cacheOf(actor.userId)
      if (cache) publish(failed(cache, op.commandId))
    },
    onSettled: () => {
      const cache = cacheOf(actor.userId)
      if (!cache) return
      const next = drain(cache)
      keepCache(actor.userId, next.cache)
      if (next.fetch) void entries.invalidate(BOARD)
      // The job page shows what the server made of the queue once it is empty: seeded steps,
      // activity and the linked CV.
      if (next.cache.pending.length === 0) void entries.invalidate(JOB)
    },
  })
  const { mutateAsync } = mutation
  return useCallback(
    async (op: BoardOp): Promise<Sent> => {
      const cache = cacheOf(actor.userId)
      if (!cache) return { ok: false, error: new Error("board not loaded") }
      publish(sent(cache, op))
      try {
        return { ok: true, response: await mutateAsync(op) }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error : new Error(String(error)) }
      }
    },
    [actor, publish, mutateAsync],
  )
}

/** Live changes from other tabs, devices and the Coach arrive as a pulse with the new version. */
function usePulse(personId: UserId) {
  const entries = usePersonCache(personId)
  useEffect(() => {
    if (typeof EventSource === "undefined") return
    const source = new EventSource("/api/pulse")
    source.addEventListener("pulse", (event) => {
      const { version } = JSON.parse((event as MessageEvent<string>).data) as { version: number }
      const known = cacheOf(personId)?.sync.lastKnown ?? 0
      if (version > known) void entries.invalidate(BOARD)
    })
    return () => source.close()
  }, [entries, personId])
}

const newCommandId = () => crypto.randomUUID() as CommandId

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

/**
 * W5.1 to W5.21: six stage columns, opened and folded per person, from real jobs. A phone
 * shows one stage at a time, named in the URL's `stage`, and swipes between them.
 */
export function ApplyBoard({ personId }: { readonly personId: string }) {
  const filter = appRoute.useSearch()
  const navigate = appRoute.useNavigate()
  const compact = useCompact()
  const stage = shownStage(filter)
  const detailOpen = Boolean(useMatch({ from: "/_app/apply/$jobNumber", shouldThrow: false }))
  const [showFilters, setShowFilters] = useState(false)
  const actor = useMemo<Actor>(() => ({ kind: "person", userId: personId as UserId }), [personId])
  const board = useBoard(actor)
  const send = useBoardCommands(actor)
  usePulse(actor.userId)
  const clock = useClock(zoneOf(board.data))
  const { announce, region } = useMoveAnnouncer()
  const [chosen, setChosen] = useState<StageId[] | null>(storedColumns)
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set())
  const [draft, setDraft] = useState<AppliedDraft | null>(null)
  const [deleting, setDeleting] = useState<BoardCard | null>(null)
  const [landing, setLanding] = useState<Landing | null>(null)
  const [adding, setAdding] = useState(false)

  const cards = useMemo(
    () => (board.data ? withDraft(board.data, draft).cards : NO_CARDS),
    [board.data, draft],
  )
  const filtering = isFiltering(filter)
  const visible = useMemo(() => filterCards(cards, filter, clock), [cards, filter, clock])
  const columns = useMemo(() => columnsOf(visible, clock), [visible, clock])
  const companies = useMemo(() => companiesOf(cards), [cards])
  // While filtering, the stages with a match open and the rest fold to their count.
  const expanded = new Set(
    filtering
      ? STAGES.map((s) => s.id).filter((id) => columns[id].length > 0)
      : (chosen ?? defaultExpanded(cards, clock)),
  )
  const setFilter = (next: BoardFilter) =>
    void navigate({
      search: (prev) => ({ ...next, stage: prev.stage }),
      replace: true,
      resetScroll: false,
    })
  const showStage = (next: StageId) =>
    void navigate({
      search: (prev) => ({ ...prev, stage: next }),
      replace: true,
      resetScroll: false,
    })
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

  const land = (jobId: string) => setLanding((l) => ({ jobId, n: (l?.n ?? 0) + 1 }))

  const remember = (receiptId: ReceiptId, what: "Move" | "Delete") => {
    lastReceipts.set(actor.userId, receiptOf(receiptId, what))
  }

  /** The toast's Undo and `Z` both send the generic receipt undo. */
  const undo = async ({ receiptId, undone, redone }: LastReceipt) => {
    const res = await send({ kind: "undo", commandId: newCommandId(), receiptId })
    if (res.ok) {
      lastReceipts.set(actor.userId, {
        receiptId: res.response.receiptId,
        undone: redone,
        redone: undone,
      })
      announce(undone)
    } else if (res.error instanceof CommandRefused && res.error.refusal.code === "changed_since")
      toast(t`This job changed since. Undo skipped.`)
    else toast(t`Couldn’t undo. Try again.`)
  }

  const run = async (card: BoardCard, entry: StageEntry) => {
    const closing = entry.to === STAGE.closed && card.stage !== STAGE.closed
    const done = send({ kind: "move", commandId: newCommandId(), jobId: card.id, entry })
    if (card.stage !== entry.to) {
      announce(t`${card.role} moved to ${STAGE_LABELS[entry.to]}.`)
      land(card.id)
    }
    // A phone shows one stage, so a job that leaves it says where it went, with Undo.
    if (closing || (compact && card.stage !== entry.to)) {
      toast.success(t`Moved to ${STAGE_LABELS[entry.to]}`, {
        action: {
          label: t`Undo`,
          onClick: () =>
            void done.then((res) =>
              res.ok ? undo(receiptOf(res.response.receiptId, "Move")) : undefined,
            ),
        },
      })
    }
    const res = await done
    if (res.ok) remember(res.response.receiptId, "Move")
    if (res.ok || res.error.message === "unauthenticated") return
    const retry = { action: { label: t`Retry`, onClick: () => void run(card, entry) } }
    if (card.stage === entry.to) {
      toast(t`Couldn’t add the close reason to ${card.role}.`, retry)
      return
    }
    land(card.id)
    announce(t`${card.role} couldn’t move. It’s back in ${STAGE_LABELS[card.stage]}.`)
    toast(t`Couldn’t move ${card.role}.`, retry)
  }

  const actions: BoardActions = {
    personId: actor.userId,
    move(card, to) {
      if (card.stage === to) return
      const keyboard = Boolean(document.activeElement?.closest("[data-job-id], [role=menu]"))
      if (to === STAGE.applied && !card.appliedOn) {
        if (!expanded.has(to)) setExpanded(to, true)
        setDraft({ jobId: card.id, appliedOn: clock.today })
        return
      }
      const entry: StageEntry =
        to === STAGE.applied
          ? { to, application: "keep" }
          : to === STAGE.closed
            ? { to, reason: null }
            : { to }
      void run(card, entry)
      if (keyboard) refocus(card.id, to)
    },
    setReason(card, reason: CloseReason) {
      void run(card, { to: STAGE.closed, reason })
    },
    remove(card) {
      setDeleting(card)
    },
    async edit(edit) {
      const res = await send({ kind: "edit", ...edit })
      if (!res.ok && res.error.message !== "unauthenticated") toast(JOB_PAGE.saveFailed)
      return res.ok
    },
    linkCv(card, cv) {
      void actions.edit({
        commandId: newCommandId(),
        name: "job.linkCv",
        input: { jobId: card.id, paperId: cv.id },
        card: { cvPaperId: cv.id, cv: { title: cv.title }, lastActivityAt: clock.now },
      })
    },
  }

  const openAdd = () => {
    if (!expanded.has(STAGE.maybe)) setExpanded(STAGE.maybe, true)
    setAdding(true)
  }

  const closeAdd = () => {
    setAdding(false)
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>("[data-add-job] button")?.focus(),
    )
  }

  const addJob = async (draft: JobDraft): Promise<AddOutcome> => {
    const res = await send({ kind: "add", commandId: newCommandId(), input: { jobs: [draft] } })
    if (res.ok) {
      const [jobId] = (res.response.result as { jobIds: string[] }).jobIds
      announce(t`${draft.role} added to ${STAGE_LABELS[STAGE.maybe]}.`)
      if (jobId) land(jobId)
      return { kind: "added" }
    }
    if (res.error instanceof CommandRefused && res.error.refusal.code === "duplicate") {
      return { kind: "duplicate", jobId: res.error.refusal.existing.id }
    }
    return { kind: "failed" }
  }

  /** W5.10's card opens the job already on the board: its stage opens and the card flashes. */
  const openJob = (jobId: string, stage: StageId) => {
    setAdding(false)
    if (!expanded.has(stage)) setExpanded(stage, true)
    if (compact) showStage(stage)
    land(jobId)
    refocus(jobId, stage)
  }

  const findJob = (jobId: string): DuplicateJob | null => {
    const card = cards.find((c) => c.id === jobId)
    return card
      ? {
          id: card.id,
          number: card.number,
          role: card.role,
          company: card.company,
          stage: card.stage,
        }
      : null
  }

  // `N` opens the add form with focus in Job link.
  useHotkeys(
    "n",
    (event) => {
      event.preventDefault()
      openAdd()
    },
    { enabled: !detailOpen },
  )

  const confirmApplied = (draftCard: BoardCard, application: Application) => {
    // The dialog shows the draft, already in Applied. The move runs from the stage it left.
    const card = board.data?.cards.find((c) => c.id === draftCard.id) ?? draftCard
    setDraft(null)
    void run(card, { to: STAGE.applied, application })
    refocus(card.id, STAGE.applied)
  }

  const confirmDelete = async (card: BoardCard) => {
    const res = await send({ kind: "delete", commandId: newCommandId(), jobId: card.id })
    if (res.ok) {
      remember(res.response.receiptId, "Delete")
      announce(`${card.role} deleted.`)
    } else toast(t`Couldn’t delete ${card.role}.`)
  }

  // A card dropped on a folded stage opens it, so the person sees where it landed.
  useJobDrop((jobId, stage) => {
    const card = cards.find((c) => c.id === jobId)
    if (!card) return
    if (!expanded.has(stage)) setExpanded(stage, true)
    actions.move(card, stage)
  })

  // `S` on a focused card opens its Move to menu.
  useHotkeys(
    "s",
    (event) => {
      const focused = document.activeElement
      if (!(focused instanceof HTMLElement) || !focused.dataset.jobId) return
      event.preventDefault()
      focused.dispatchEvent(new Event(OPEN_MOVE_TO))
    },
    { enabled: !detailOpen },
  )

  // `Z` undoes the person's last receipt, as the toast's Undo does. Text fields keep their `z`.
  useHotkeys("z", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    const last = lastReceipts.get(actor.userId)
    if (!last) return
    event.preventDefault()
    void undo(last)
  })

  const draftCard = draft ? (cards.find((c) => c.id === draft.jobId) ?? null) : null
  const view = useMemo(() => ({ cards, clock, status: board.status }), [cards, clock, board.status])
  const counts = Object.fromEntries(STAGES.map(({ id }) => [id, columns[id].length])) as Record<
    StageId,
    number
  >

  const column = (id: StageId, onCollapse?: () => void) => (
    <Column
      key={id}
      stage={id}
      cards={columns[id]}
      clock={clock}
      landing={landing}
      onCollapse={onCollapse}
      top={
        id === STAGE.maybe && !filtering ? (
          <div data-add-job>
            <AddJob
              personId={actor.userId}
              open={adding}
              onOpen={openAdd}
              onClose={closeAdd}
              onAdd={addJob}
              onOpenJob={openJob}
              findJob={findJob}
            />
          </div>
        ) : undefined
      }
    />
  )

  // The job page lies over the board, which stays mounted, so closing it finds the board
  // scrolled where the person left it.
  return (
    <BoardActionsContext.Provider value={actions}>
      <BoardViewContext.Provider value={view}>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {region}
          <div inert={detailOpen} className="flex min-h-0 min-w-0 flex-1 flex-col">
            <MainPanel
              title={t`Apply`}
              actions={
                <FilterButton
                  open={showFilters || filtering}
                  onToggle={() => {
                    if (filtering) setFilter({})
                    setShowFilters(!(showFilters || filtering))
                  }}
                />
              }
            >
              <div className={compact ? "flex h-full min-h-0 flex-col" : "contents"}>
                {(showFilters || filtering) && (
                  <FilterBar
                    filter={filter}
                    companies={companies}
                    count={visible.length}
                    onChange={setFilter}
                  />
                )}
                {board.isError ? (
                  <PanelEmpty>
                    <Trans>Your board didn’t load. Reload the page to try again.</Trans>
                  </PanelEmpty>
                ) : board.isPending ? null : (
                  <>
                    {moves.length > 0 && (
                      <QuietMovesBanner
                        count={moves.length}
                        onSee={() => {
                          setExpanded(STAGE.not_now, true)
                          if (compact) showStage(STAGE.not_now)
                          markSeen()
                        }}
                        onDismiss={markSeen}
                      />
                    )}
                    {compact ? (
                      <StagePager
                        current={stage}
                        counts={counts}
                        onSelect={showStage}
                        page={(id) => column(id)}
                      />
                    ) : (
                      <div className="mx-auto flex w-max items-start gap-3.5 px-6 py-3">
                        {STAGES.map(({ id }) =>
                          expanded.has(id) ? (
                            column(id, () => setExpanded(id, false))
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
                    )}
                    <MarkAppliedDialog
                      userId={actor.userId}
                      card={draftCard}
                      today={clock.today}
                      onConfirm={confirmApplied}
                      onCancel={() => {
                        const left = draft && board.data?.cards.find((c) => c.id === draft.jobId)
                        if (left) refocus(left.id, left.stage)
                        setDraft(null)
                      }}
                    />
                    <DeleteJobDialog
                      card={deleting}
                      onOpenChange={(open) => !open && setDeleting(null)}
                      onConfirm={(card) => void confirmDelete(card)}
                    />
                  </>
                )}
              </div>
            </MainPanel>
          </div>
          <Outlet />
        </div>
      </BoardViewContext.Provider>
    </BoardActionsContext.Provider>
  )
}

/**
 * After a keyboard move the card remounts in its new column, and focus follows it there.
 * A folded stage has no cards to focus, so its pill takes focus instead.
 */
function refocus(jobId: string, stage: StageId) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const target =
        document.querySelector<HTMLElement>(`[data-job-id="${jobId}"]`) ??
        document.querySelector<HTMLElement>(`button[data-stage="${stage}"]`)
      target?.focus()
    }),
  )
}
