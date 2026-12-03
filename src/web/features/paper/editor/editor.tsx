import { t } from "@lingui/core/macro"
import { useNavigate } from "@tanstack/react-router"
import type { Editor } from "@tiptap/core"
import { getVersion } from "prosemirror-collab"
import type { Node } from "@tiptap/pm/model"
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import type { UserId } from "../../../../domain/ids.ts"
import type { FitVerdict } from "../../../../domain/paper/fit.ts"
import type { PaperDocJson } from "../../../../domain/paper/json.ts"
import type { PaperId } from "../../../../domain/paper/ids.ts"
import { DEFAULT_DESIGN, Design, type PaperKind } from "../../../../domain/paper/templates.ts"
import { type DataKey, usePersonCache } from "../../../lib/person-query.ts"
import { personFetch, postJson } from "../../../lib/session.ts"
import { AskCoachPill } from "./ask-coach-pill.tsx"
import { ChangePopover } from "./changes.tsx"
import { EditorCoachPanel } from "./coach-panel.tsx"
import { writingPlugin } from "./writing-decoration.tsx"
import { useCommand } from "../../../lib/use-command.ts"
import { FAVORITES, useFavorites } from "../../../shell/favorites.tsx"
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

import { FitMeter, FitStore, fitPlugin } from "./fit-meter.tsx"
import { IncomingGate } from "./incoming-gate.ts"
import { PaperHeader } from "./menubar.tsx"
import { type PendingRecord, type PendingStore, indexedDbStore } from "./pending-store.ts"
import { EDITABLE_ATTRIBUTES, createPaperEditor, replaySteps } from "./setup.ts"
import { Sheet } from "./sheet.tsx"
import { Toolbar } from "./toolbar.tsx"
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

/** W4.1 to W4.10 with the Coach panel closed (W4.3): header, toolbar and the sheet. */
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return
      if (e.key === "o") {
        e.preventDefault()
        void navigate({ to: "/paper" })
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

  return (
    <div className="paper-chrome flex h-dvh flex-col bg-editor">
      {editor && (
        <>
          <PaperHeader
            editor={editor}
            title={paper.title}
            coachOpen={coachOpen}
            onCoach={() => (coachOpen ? setCoachOpen(false) : openCoach())}
            favorite={favorite}
            zoom={zoom}
            spellcheck={spellcheck}
            onRename={(title) =>
              void settled(rename.send({ paperId: paper.id as PaperId, title }), [
                ["paper", paper.id],
                PAPERS,
                FAVORITES,
              ])
            }
            onFavorite={(on) =>
              void settled(toggleFavorite.send({ kind: "paper", targetId: paper.id, on }), [
                FAVORITES,
              ])
            }
            onNew={() =>
              void create
                .send({ kind: "cv" })
                .then((res) => {
                  const { paperId } = res.result as { paperId: string }
                  void navigate({ to: "/paper/$id", params: { id: paperId } })
                })
                .catch(() => toast(t`Couldn't make a new Paper. Try again.`))
            }
            onZoom={setZoom}
            onSpellcheck={setSpellcheck}
            onDownload={download}
            onPrint={() => printPaper(paper.id)}
          />
        </>
      )}
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          {editor && (
            <Toolbar
              editor={editor}
              zoom={zoom}
              onZoom={setZoom}
              spellcheck={spellcheck}
              onSpellcheck={setSpellcheck}
              onPrint={() => printPaper(paper.id)}
            />
          )}
          <div data-paper-scroller className="min-h-0 flex-1 overflow-auto px-6 pt-5 pb-16">
            <div className="mx-auto w-fit">
              <Sheet kind={paper.kind} design={design} zoom={zoom} mount={mount}>
                {editor && <FitMeter store={fit} />}
              </Sheet>
            </div>
          </div>
        </main>
        {editor && coachOpen && (
          <aside aria-label={t`Coach`} className="shrink-0 pr-4 pb-4">
            <EditorCoachPanel
              editor={editor}
              paper={{ id: paper.id, title: paper.title, kind: paper.kind }}
              selection={selection}
              onSelectionUsed={() => setSelection(null)}
              inputRef={coachInput}
            />
          </aside>
        )}
      </div>
      {editor && <ChangePopover editor={editor} paperId={paper.id} />}
      {editor && <AskCoachPill editor={editor} onAsk={(text) => openCoach(text)} />}
    </div>
  )
}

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
