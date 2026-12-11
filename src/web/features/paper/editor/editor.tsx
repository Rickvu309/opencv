import { t } from "@lingui/core/macro"
import { Link, useNavigate } from "@tanstack/react-router"
import type { Editor } from "@tiptap/core"
import { getVersion } from "prosemirror-collab"
import type { Node } from "@tiptap/pm/model"
import { Download, Maximize2, X } from "lucide-react"
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { UserId } from "../../../../domain/ids.ts"
import type { FitVerdict } from "../../../../domain/paper/fit.ts"
import type { PaperDocJson } from "../../../../domain/paper/json.ts"
import type { PaperId } from "../../../../domain/paper/ids.ts"
import { DEFAULT_DESIGN, Design, type PaperKind } from "../../../../domain/paper/templates.ts"
import { type DataKey, usePersonCache } from "../../../lib/person-query.ts"
import { personFetch, postJson } from "../../../lib/session.ts"
import { AskCoachPill } from "./ask-coach-pill.tsx"
import { ChangePopover, PendingChanges } from "./changes.tsx"
import { EditorCoachPanel } from "./coach-panel.tsx"
import { useWritingDecoration, writingPlugin } from "./writing-decoration.tsx"
import { useCommand } from "../../../lib/use-command.ts"
import { useCompact } from "../../../lib/compact.ts"
import { FAVORITES, useFavorites } from "../../../shell/favorites.tsx"
import { cx } from "../../../ui/cx.ts"
import { IconButton } from "../../../ui/button.tsx"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../../ui/menu.tsx"
import { Sheet as SheetRoot, SheetPopup } from "../../../ui/sheet.tsx"
import { toast } from "../../../ui/toast.tsx"
import "../../../ui/fonts/faces.css"
import "../templates/sheet.css"
import "../templates/classic.css"
import "../templates/modern.css"
import "../templates/compact.css"
import "./editor.css"
import { type PaperFile, downloadPaper, printPaper } from "../download.ts"
import { PAPERS } from "../library.tsx"
import { type AppendAnswer, PaperSync, type StepsSince, type Transport } from "./collab.ts"

import { FitCheck, FitMeter, FitStore, fitPlugin, fitToOnePage } from "./fit-meter.tsx"
import { IncomingGate } from "./incoming-gate.ts"
import { PaperHeader } from "./menubar.tsx"
import { type PendingRecord, type PendingStore, indexedDbStore } from "./pending-store.ts"
import { PhoneHeader, PhoneToolbar } from "./phone.tsx"
import { EDITABLE_ATTRIBUTES, createPaperEditor, replaySteps } from "./setup.ts"
import { SHEET_WIDTH, Sheet } from "./sheet.tsx"
import { DockToolbar, Toolbar } from "./toolbar.tsx"
import { type PaperView, useFitZoom, useKeyboardInset, usePaperView } from "./view.ts"
import "./write.css"
import { useZoom } from "./zoom.tsx"

export type EditablePaper = {
  readonly id: string
  readonly kind: PaperKind
  readonly title: string
  readonly doc: PaperDocJson
  readonly docVersion: number
}

/** Sends land every 300 to 500 ms. */
const TICK_MS = 400

/** The block the caret is in and every block around it, so the Coach holds edits there. */
function typingIds(editor: Editor | null): string[] {
  if (!editor) return []
  const $head = editor.state.selection.$head
  const ids: string[] = []
  for (let depth = $head.depth; depth > 0; depth--) {
    const id = $head.node(depth).attrs.id as string | null | undefined
    if (id) ids.push(id)
  }
  return ids
}

function transportFor(personId: string, paperId: string, typing: () => string[]): Transport {
  const path = `/api/paper/${encodeURIComponent(paperId)}/steps`
  return {
    async post(batch) {
      const res = await postJson(path, { ...batch, typing: typing() })
      if (res.status === 401) throw new Error("unauthenticated")
      if (res.status === 400 || res.status === 413) {
        const body = (await res.json().catch(() => ({}))) as { code?: string }
        return { status: "rejected", code: body.code ?? `steps ${res.status}` }
      }
      if (![200, 409, 422].includes(res.status)) throw new Error(`steps ${res.status}`)
      const answer = (await res.json()) as AppendAnswer | { code: string }
      if ("code" in answer && answer.code === "seq_reused") return { status: "seq_reused" }
      return answer as AppendAnswer
    },
    async since(version) {
      const res = await personFetch(personId, `${path}?since=${version}`)
      if (!res.ok) throw new Error(`steps ${res.status}`)
      return (await res.json()) as StepsSince
    },
  }
}

/** Holds a Web Lock for as long as this tab owns the client id, so two tabs never share one. */
function tryLock(name: string): Promise<(() => void) | null> {
  if (!("locks" in navigator)) return Promise.resolve(() => {})
  return new Promise((resolve) => {
    void navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(null)
        return
      }
      return new Promise<void>((release) => resolve(release))
    })
  })
}

/** Adopts steps a closed or crashed tab left behind, or starts a fresh client. */
async function claimClient(store: PendingStore, paperId: string, version: number) {
  const records = await store.list(paperId).catch(() => [] as PendingRecord[])
  for (const record of records) {
    if (record.version > version) continue
    const release = await tryLock(`opencv-paper:${record.clientId}`)
    if (release) return { clientId: record.clientId, record, release }
  }
  const clientId = crypto.randomUUID()
  return {
    clientId,
    record: null,
    release: (await tryLock(`opencv-paper:${clientId}`)) ?? (() => {}),
  }
}

function reloadSoon(message: string) {
  toast(message)
  setTimeout(() => window.location.reload(), 1500)
}

/**
 * The sheet's text events, stopped once ProseMirror has handled them. React has no handler
 * inside the sheet, and its root listener would otherwise walk the tree on every keystroke.
 * Keydown still bubbles, for the app's shortcuts.
 */
const SHEET_ONLY_EVENTS = [
  "keypress",
  "keyup",
  "beforeinput",
  "textInput",
  "input",
  "compositionstart",
  "compositionupdate",
  "compositionend",
] as const

/** Builds the editor and its sync for one Paper, and tears both down on leave. */
function usePaperEditor(userId: UserId, current: EditablePaper, fit: FitStore) {
  const mount = useRef<HTMLDivElement>(null)
  // The editor owns the text once open, so a refetch after a rename never rebuilds it.
  // The route keys this component by Paper id, so another Paper mounts a fresh one.
  const [opened] = useState(current)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [sync, setSync] = useState<PaperSync | null>(null)

  useEffect(() => {
    const element = mount.current
    const paper = opened
    if (!element) return
    let disposed = false
    let cleanup = () => {}
    const store = indexedDbStore
    void claimClient(store, paper.id, paper.docVersion).then(({ clientId, record, release }) => {
      if (disposed) {
        release()
        return
      }
      let lastInput = 0
      let instance: Editor | null = null
      const gate = new IncomingGate(() => instance?.view.composing ?? false)
      instance = createPaperEditor({
        element,
        kind: paper.kind,
        doc: record?.doc ?? paper.doc,
        version: record?.version ?? paper.docVersion,
        clientId,
        gate,
        onInput: () => {
          lastInput = performance.now()
        },
        plugins: [fitPlugin(fit), writingPlugin()],
      })
      const stop = (e: Event) => e.stopPropagation()
      for (const type of SHEET_ONLY_EVENTS) element.addEventListener(type, stop)
      const created = instance
      if (record) replaySteps(created.view, record.steps)
      const sync = new PaperSync({
        host: {
          schema: created.schema,
          state: () => created.state,
          dispatch: (tr) => created.view.dispatch(tr),
        },
        paperId: paper.id,
        clientId,
        transport: transportFor(userId, paper.id, () => typingIds(created)),
        store,
        gate,
        doc: created.schema.nodeFromJSON(record?.doc ?? paper.doc),
        confirmed: record?.confirmed ?? 0,
        ...(record?.refused !== undefined && { refused: record.refused }),
        lastInput: () => lastInput,
        onGap: () => reloadSoon(t`This Paper changed in another tab. Reloading it.`),
        onRefused: () => showRefused(),
      })
      const showRefused = () =>
        toast(t`Couldn't save your changes. They're kept in this browser.`, {
          id: `paper-unsaved-${paper.id}`,
          duration: Number.POSITIVE_INFINITY,
          action: {
            label: t`Discard`,
            onClick: () => void sync.discard().finally(() => window.location.reload()),
          },
        })
      if (sync.local) showRefused()
      created.on("update", () => sync.changed())
      const timer = setInterval(() => void sync.tick(), TICK_MS)
      const onHide = () => {
        if (document.visibilityState === "hidden") void sync.tick()
      }
      document.addEventListener("visibilitychange", onHide)
      setEditor(created)
      setSync(sync)
      cleanup = () => {
        clearInterval(timer)
        document.removeEventListener("visibilitychange", onHide)
        for (const type of SHEET_ONLY_EVENTS) element.removeEventListener(type, stop)
        void sync.tick().finally(() => {
          sync.stop()
          release()
        })
        created.destroy()
      }
    })
    return () => {
      disposed = true
      cleanup()
      setEditor(null)
      setSync(null)
    }
  }, [userId, opened, fit])

  return { mount, editor, sync }
}

/** How long typing must pause before the server measures the fit. */
const FIT_DEBOUNCE_MS = 1200

/**
 * After a pause with every step saved, asks the server for the FitVerdict. The meter shows it
 * only while it is still about this tab's version.
 */
function useServerFit(
  editor: Editor | null,
  sync: PaperSync | null,
  userId: UserId,
  paperId: string,
  fit: FitStore,
) {
  useEffect(() => {
    if (!editor || !sync) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const ask = async () => {
      if (!sync.settled) {
        timer = setTimeout(() => void ask(), FIT_DEBOUNCE_MS)
        return
      }
      const res = await personFetch(userId, `/api/paper/${paperId}/fit`).catch(() => null)
      if (stopped || !res?.ok) return
      const verdict = (await res.json()) as FitVerdict
      if (verdict.version === getVersion(editor.state) && sync.settled) fit.setServer(verdict)
    }
    const onChange = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged) return
      clearTimeout(timer)
      timer = setTimeout(() => void ask(), FIT_DEBOUNCE_MS)
    }
    editor.on("transaction", onChange)
    timer = setTimeout(() => void ask(), 0)
    return () => {
      stopped = true
      clearTimeout(timer)
      editor.off("transaction", onChange)
    }
  }, [editor, sync, userId, paperId, fit])
}

/** Waits up to about five seconds for this tab's steps to reach the server. */
async function saved(sync: PaperSync | null): Promise<boolean> {
  for (let i = 0; i < 25 && sync && !sync.settled; i++) {
    await sync.tick()
    if (!sync.settled) await new Promise((resolve) => setTimeout(resolve, 200))
  }
  return sync?.settled ?? false
}

/** A Coach change still waiting to be kept or undone. */
function hasPendingChanges(doc: Node): boolean {
  let found = false
  doc.descendants((node) => {
    if (found) return false
    found =
      Boolean(node.attrs.suggest) ||
      node.marks.some((m) => m.type.name === "insertion" || m.type.name === "deletion")
    return !found
  })
  return found
}

function useSpellcheck(editor: Editor | null): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true)
  return [
    on,
    (next) => {
      setOn(next)
      editor?.setOptions({
        editorProps: { attributes: { ...EDITABLE_ATTRIBUTES, spellcheck: String(next) } },
      })
    },
  ]
}

/** The selected text, which a phone's Ask Coach hands the Coach as context. */
function selectedText(editor: Editor): string | null {
  const { from, to, empty } = editor.state.selection
  const text = empty ? "" : editor.state.doc.textBetween(from, to, " ").trim()
  return text ? text.normalize("NFC") : null
}

/**
 * W4.1 to W4.10 with the Coach panel closed (W4.3): header, toolbar and the sheet. Below 640 px
 * the phone gets its own header and bottom toolbar, Write or Page, and the Coach in a sheet.
 */
export function PaperEditor({ paper, userId }: { paper: EditablePaper; userId: UserId }) {
  const [fit] = useState(() => new FitStore())
  const { mount, editor, sync } = usePaperEditor(userId, paper, fit)
  useServerFit(editor, sync, userId, paper.id, fit)
  const design = useDesign(editor, paper)
  const [zoom, setZoom] = useZoom()
  const [spellcheck, setSpellcheck] = useSpellcheck(editor)
  const navigate = useNavigate()
  const cache = usePersonCache(userId)
  const favorites = useFavorites(userId)
  const favorite = favorites.some((f) => f.kind === "paper" && f.targetId === paper.id)
  const toggleFavorite = useCommand("favorite.toggle", { userId })
  const rename = useCommand("paper.rename", { userId })
  const create = useCommand("paper.create", { userId })
  const [coachOpen, setCoachOpen] = useState(false)
  const [selection, setSelection] = useState<string | null>(null)
  const coachInput = useRef<HTMLTextAreaElement>(null)
  const openCoach = (picked: string | null = null) => {
    if (picked) setSelection(picked)
    setCoachOpen(true)
    requestAnimationFrame(() => coachInput.current?.focus())
  }
  const compact = useCompact()
  const [chosenView, setView] = usePaperView()
  const view: PaperView = compact ? chosenView : "page"
  const shownZoom = useFitZoom()
  const keyboard = useKeyboardInset()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return
      if (e.key === "o") {
        e.preventDefault()
        void navigate({ to: "/cvs" })
      } else if (e.key === "p") {
        e.preventDefault()
        printPaper(paper.id)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [navigate, paper.id])

  const download = (file: PaperFile) => {
    const go = async () => {
      if (!(await saved(sync)))
        toast(t`Couldn't save your latest changes, so the file leaves them out.`)
      await downloadPaper(userId, paper.id, paper.title, file)
    }
    if (editor && hasPendingChanges(editor.state.doc)) {
      toast(t`Coach changes are still pending. The file leaves them out.`, {
        action: { label: t`Download`, onClick: () => void go() },
      })
    } else void go()
  }

  const settled = async (sent: Promise<unknown>, keys: readonly DataKey[]) => {
    try {
      await sent
    } catch {
      toast(t`Couldn't save that change. Try again.`)
    }
    await Promise.all(keys.map((key) => cache.invalidate(key)))
  }

  const onRename = (title: string) =>
    void settled(rename.send({ paperId: paper.id as PaperId, title }), [
      ["paper", paper.id],
      PAPERS,
      FAVORITES,
    ])
  const onNew = () =>
    void create
      .send({ kind: "cv" })
      .then((res) => {
        const { paperId } = res.result as { paperId: string }
        void navigate({ to: "/cvs/$id", params: { id: paperId } })
      })
      .catch(() => toast(t`Couldn't make a new Paper. Try again.`))
  const coachPaper = { id: paper.id, title: paper.title, kind: paper.kind }

  // One tree for both layouts: the sheet keeps its place, so turning a phone past 640 px keeps
  // the editor that ProseMirror mounted into it.
  return (
    <div
      className={cx(
        "paper-chrome flex h-dvh flex-col bg-editor",
        compact && "pt-[env(safe-area-inset-top,0px)]",
      )}
    >
      {editor &&
        (compact ? (
          <PhoneHeader
            editor={editor}
            title={paper.title}
            view={view}
            onView={setView}
            onRename={onRename}
            onNew={onNew}
            onDownload={download}
            onPrint={() => printPaper(paper.id)}
            onCoach={() => openCoach()}
          />
        ) : (
          <PaperHeader
            editor={editor}
            title={paper.title}
            coachOpen={coachOpen}
            onCoach={() => (coachOpen ? setCoachOpen(false) : openCoach())}
            favorite={favorite}
            zoom={zoom}
            spellcheck={spellcheck}
            onRename={onRename}
            onFavorite={(on) =>
              void settled(toggleFavorite.send({ kind: "paper", targetId: paper.id, on }), [
                FAVORITES,
              ])
            }
            onNew={onNew}
            onZoom={setZoom}
            onSpellcheck={setSpellcheck}
            onDownload={download}
            onPrint={() => printPaper(paper.id)}
          />
        ))}
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          {editor && !compact && (
            <Toolbar
              editor={editor}
              zoom={zoom}
              onZoom={setZoom}
              spellcheck={spellcheck}
              onSpellcheck={setSpellcheck}
              onPrint={() => printPaper(paper.id)}
            />
          )}
          <div
            data-paper-scroller
            className={
              !compact
                ? "min-h-0 flex-1 overflow-auto px-6 pt-5 pb-16"
                : view === "write"
                  ? "min-h-0 flex-1 overflow-auto overscroll-contain bg-card"
                  : "paper-fit-outside min-h-0 flex-1 overflow-auto overscroll-contain px-4 pt-3 pb-8"
            }
          >
            {editor && compact && view === "page" && (
              <FitCheck
                store={fit}
                onFit={() => fitToOnePage(editor.state, editor.view.dispatch, editor.view)}
              />
            )}
            <div
              className={
                !compact ? "mx-auto w-fit" : view === "write" ? undefined : "mx-auto mt-3 w-fit"
              }
            >
              <Sheet
                kind={paper.kind}
                design={design}
                zoom={compact ? shownZoom : zoom}
                write={view === "write"}
                mount={mount}
              >
                {editor && <FitMeter store={fit} />}
              </Sheet>
            </div>
          </div>
        </main>
        {editor && coachOpen && !compact && (
          <aside aria-label={t`Coach`} className="shrink-0 pr-4 pb-4">
            <EditorCoachPanel
              editor={editor}
              paper={coachPaper}
              selection={selection}
              onSelectionUsed={() => setSelection(null)}
              inputRef={coachInput}
            />
          </aside>
        )}
      </div>
      {editor && compact && (
        <PhoneToolbar
          editor={editor}
          keyboard={keyboard}
          onCoach={() => openCoach(selectedText(editor))}
        />
      )}
      {editor && compact && (
        <SheetRoot open={coachOpen} onOpenChange={setCoachOpen}>
          <SheetPopup title={t`Coach`}>
            <div className="h-[min(640px,calc(100dvh-140px))]">
              <EditorCoachPanel
                editor={editor}
                paper={coachPaper}
                selection={selection}
                onSelectionUsed={() => setSelection(null)}
                inputRef={coachInput}
                inSheet
              />
            </div>
          </SheetPopup>
        </SheetRoot>
      )}
      {editor && <ChangePopover editor={editor} paperId={paper.id} />}
      {editor && !compact && <AskCoachPill editor={editor} onAsk={(text) => openCoach(text)} />}
    </div>
  )
}

/** Saved while every step this tab made has reached the server, else Saving. */
function useSaved(sync: PaperSync | null): boolean {
  const [settled, setSettled] = useState(true)
  useEffect(() => {
    if (!sync) return
    const timer = setInterval(() => setSettled(sync.settled), TICK_MS)
    return () => clearInterval(timer)
  }, [sync])
  return settled
}

/** The page's zoom in the workspace: about 70% beside the chat at 1440, larger on wider screens. */
function useDockZoom(scroller: RefObject<HTMLDivElement | null>): number {
  const [zoom, setZoom] = useState(70)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      const fit = Math.round(((el.clientWidth - 220) / SHEET_WIDTH) * 100)
      setZoom(Math.min(100, Math.max(50, fit)))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [scroller])
  return zoom
}

/**
 * The Dec 2026 workspace's CV panel beside the chat: title, Saved, Share and Download, close,
 * a short toolbar, the Coach's pending changes and the page. `writing` is the block a live run
 * is changing; `onAsk` hands selected text to the chat.
 */
export function DockedPaper({
  paper,
  userId,
  writing,
  onAsk,
  onClose,
}: {
  paper: EditablePaper
  userId: UserId
  writing: string | null
  onAsk: (selection: string) => void
  onClose: () => void
}) {
  const [fit] = useState(() => new FitStore())
  const { mount, editor, sync } = usePaperEditor(userId, paper, fit)
  useServerFit(editor, sync, userId, paper.id, fit)
  useWritingDecoration(editor, writing)
  const design = useDesign(editor, paper)
  const isSaved = useSaved(sync)
  const scroller = useRef<HTMLDivElement>(null)
  const zoom = useDockZoom(scroller)

  const download = async (file: PaperFile) => {
    if (editor && hasPendingChanges(editor.state.doc))
      toast(t`Coach changes are still pending. The file leaves them out.`)
    if (!(await saved(sync)))
      toast(t`Couldn't save your latest changes, so the file leaves them out.`)
    await downloadPaper(userId, paper.id, paper.title, file)
  }

  return (
    <section
      aria-label={paper.title}
      className="paper-chrome flex min-h-0 min-w-0 flex-1 flex-col bg-card"
    >
      <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-rule pr-4 pl-6">
        <h2 className="min-w-0 truncate text-15 font-semibold text-ink">{paper.title}</h2>
        <span
          role="status"
          className="inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-full bg-track px-2 text-12 font-medium text-ink-meta"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-ink-muted" />
          {isSaved ? t`Saved` : t`Saving`}
        </span>
        <span className="flex-1" />
        <Menu>
          <MenuTrigger className={dockButton}>
            <Download aria-hidden size={15} strokeWidth={1.75} />
            {t`Download`}
          </MenuTrigger>
          <MenuPopup side="bottom" align="end" className="w-48">
            <MenuItem onClick={() => void download("pdf")}>{t`PDF`}</MenuItem>
            <MenuItem onClick={() => void download("docx")}>{t`Word (.docx)`}</MenuItem>
          </MenuPopup>
        </Menu>
        <Link
          to="/cvs/$id/edit"
          params={{ id: paper.id }}
          aria-label={t`Open the full editor`}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-6 text-ink-meta transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink"
        >
          <Maximize2 aria-hidden size={15} strokeWidth={1.75} />
        </Link>
        <IconButton
          label={t`Close CV`}
          icon={<X size={16} strokeWidth={1.75} />}
          onClick={onClose}
          className="size-8 rounded-6 text-ink-meta hover:bg-chip hover:text-ink"
        />
      </header>
      {editor && <DockToolbar editor={editor} />}
      {editor && <PendingChanges editor={editor} paperId={paper.id} />}
      <div
        ref={scroller}
        data-paper-scroller
        className="min-h-0 flex-1 overflow-auto bg-sidebar px-6 pt-7 pb-16"
      >
        <div className="mx-auto w-fit rounded-4 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_4px_16px_rgb(20_22_40/0.06)]">
          <Sheet kind={paper.kind} design={design} zoom={zoom} mount={mount}>
            {editor && <FitMeter store={fit} />}
          </Sheet>
        </div>
      </div>
      {editor && <ChangePopover editor={editor} paperId={paper.id} />}
      {editor && <AskCoachPill editor={editor} onAsk={onAsk} />}
    </section>
  )
}

const dockButton =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-8 border border-line bg-card px-3 text-13 font-medium text-ink transition-colors duration-150 ease-micro hover:bg-chip data-popup-open:bg-chip"

/** The Template, font and size the sheet shows: the document's, live once the editor runs. */
function useDesign(editor: Editor | null, paper: EditablePaper): Design {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!editor) return () => {}
      editor.on("transaction", onChange)
      return () => {
        editor.off("transaction", onChange)
      }
    },
    [editor],
  )
  // The design attribute object changes only through its own step, so typing costs one compare.
  const raw: unknown = useSyncExternalStore(subscribe, () =>
    editor ? editor.state.doc.attrs.design : paper.doc.attrs?.design,
  )
  return useMemo(() => {
    const parsed = Design.safeParse(raw)
    return parsed.success ? parsed.data : DEFAULT_DESIGN
  }, [raw])
}
