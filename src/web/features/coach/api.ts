import { useRouterState } from "@tanstack/react-router"
import {
  type ProposalStatus,
  type RunStatus,
  type RunView,
  isFinished,
} from "../../../domain/coach/events.ts"
import type { WeeklyUsage } from "../../../domain/coach/limit.ts"
import type { PlanId } from "../../../domain/coach/plans.ts"
import type { WritingLength } from "../../../domain/coach/writing.ts"
import type { Instant } from "../../../domain/time.ts"
import { type DataKey, usePersonCache, usePersonQuery } from "../../lib/person-query.ts"
import { postJson } from "../../lib/session.ts"

export type FileChip = {
  readonly id: string
  readonly name: string
  readonly mediaType: string
  readonly size: number
  readonly pages: number | null
}

export type ChatSummary = {
  readonly id: string
  readonly title: string
  /** The CV or letter the chat writes, shown beside it. */
  readonly paperId: string | null
  readonly updatedAt: Instant
}

export type ChatMessage = {
  readonly id: string
  readonly text: string
  readonly files: readonly FileChip[]
  readonly createdAt: Instant
}

export type ChatRun = {
  readonly id: string
  readonly status: RunStatus
  readonly view: RunView
  readonly decisions: Readonly<Record<string, ProposalStatus>>
  readonly changed: boolean
  readonly undone: boolean
}

export type ChatItem = { readonly message: ChatMessage; readonly run: ChatRun | null }

export type ChatDetail = {
  readonly chat: {
    readonly id: string
    readonly title: string
    /** The CV the chat writes, which the workspace shows beside it. */
    readonly paperId: string | null
    readonly createdAt: Instant
  }
  readonly items: readonly ChatItem[]
}

export type CoachUsage = WeeklyUsage & { readonly plan: PlanId }

export type SendResult =
  | { readonly kind: "started"; readonly runId: string }
  | { readonly kind: "queued" }
  | { readonly kind: "limit_reached"; readonly resetsAt: Instant }
  | { readonly kind: "too_fast"; readonly retryAfterMs: number }

type Me = { readonly id: string; readonly name: string }

/** The person, from the app shell's route or the editor's, which both load it. */
export function useMe(): Me {
  const me = useRouterState({
    select: (s) =>
      s.matches.findLast((m) => (m.context as { me?: Me } | undefined)?.me)?.context as
        | { me: Me }
        | undefined,
  })?.me
  if (!me) throw new Error("useMe outside a signed-in route")
  return me
}

/** What a message sent from the editor carries: the open Paper and the selected text (W4.12). */
export type MessageContext = {
  readonly paperId?: string
  readonly selection?: string
  readonly jobNumbers?: readonly number[]
  /** Document writing is on: the Coach writes into `paperId` at this length. */
  readonly writing?: { readonly length: WritingLength }
}

export const CHATS: DataKey = ["coach", "chats"]
export const chatKey = (chatId: string): DataKey => ["coach", "chat", chatId]
export const USAGE: DataKey = ["coach", "usage"]

async function json<T>(res: Response, path: string): Promise<T> {
  if (!res.ok) throw new Error(`${path} ${res.status}`)
  return (await res.json()) as T
}

export function useChats(enabled = true, paperId?: string) {
  const me = useMe()
  return usePersonQuery(
    me.id,
    paperId ? [...CHATS, paperId] : CHATS,
    async (request) => {
      const path = paperId
        ? `/api/coach/chats?paperId=${encodeURIComponent(paperId)}`
        : "/api/coach/chats"
      return (await json<{ chats: ChatSummary[] }>(await request(path), path)).chats
    },
    { enabled, staleTime: 10_000 },
  )
}

/** One chat. `enabled` is false for a chat that has no message yet, which the server doesn't know. */
export function useChat(chatId: string, enabled = true) {
  const me = useMe()
  return usePersonQuery(
    me.id,
    chatKey(chatId),
    async (request): Promise<ChatDetail | null> => {
      const path = `/api/coach/chats/${encodeURIComponent(chatId)}`
      const res = await request(path)
      if (res.status === 404) return null
      return json<ChatDetail>(res, path)
    },
    // A queued message gets its run when the working one ends; look again until it has one.
    {
      enabled,
      refetchInterval: (data) => {
        const items = data?.items ?? []
        const waiting = items.some((i) => i.run === null)
        const live = items.some((i) => i.run !== null && !isFinished(i.run.status))
        return waiting && !live ? 1500 : false
      },
    },
  )
}

export function useUsage() {
  const me = useMe()
  return usePersonQuery(
    me.id,
    USAGE,
    async (request) => {
      const path = "/api/coach/usage"
      return json<CoachUsage>(await request(path), path)
    },
    { staleTime: 30_000 },
  )
}

/** Sends a message. A 429 for the Weekly limit marks it reached in the cached usage. */
export function useSendMessage() {
  const me = useMe()
  const cache = usePersonCache(me.id)
  return async (
    chatId: string,
    body: { messageId: string; text: string; fileIds?: string[]; context?: MessageContext },
  ): Promise<SendResult> => {
    const res = await postJson(`/api/coach/chats/${encodeURIComponent(chatId)}/messages`, body, {
      credentials: "same-origin",
    })
    if (res.status !== 200 && res.status !== 429) throw new Error(`send ${res.status}`)
    const result = (await res.json()) as SendResult
    if (result.kind === "limit_reached") {
      cache.set<CoachUsage>(USAGE, (u) =>
        u ? { ...u, reached: true, percent: 100, resetsAt: result.resetsAt } : u,
      )
    }
    void cache.invalidate(CHATS)
    return result
  }
}

export const stopRun = (runId: string) =>
  postJson(`/api/coach/runs/${encodeURIComponent(runId)}/stop`, {}, { credentials: "same-origin" })

export const answerQuestion = (
  runId: string,
  questionId: string,
  text: string,
  optionId?: string,
) =>
  postJson(
    `/api/coach/runs/${encodeURIComponent(runId)}/answer`,
    { questionId, text, ...(optionId ? { optionId } : {}) },
    { credentials: "same-origin" },
  )

export type UploadError = "too_large" | "unsupported" | "failed"

/** Uploads one file with progress, which fetch can't report. */
export function uploadFile(
  file: File,
  onProgress: (fraction: number) => void,
): { promise: Promise<FileChip>; abort: () => void } {
  const xhr = new XMLHttpRequest()
  const promise = new Promise<FileChip>((resolve, reject) => {
    xhr.open("POST", "/api/coach/files")
    xhr.withCredentials = true
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    xhr.onload = () => {
      if (xhr.status === 200) resolve(JSON.parse(xhr.responseText) as FileChip)
      else
        reject(
          new Error(
            xhr.status === 413 ? "too_large" : xhr.status === 415 ? "unsupported" : "failed",
          ),
        )
    }
    xhr.onerror = () => reject(new Error("failed"))
    xhr.onabort = () => reject(new Error("aborted"))
    const form = new FormData()
    form.append("file", file)
    xhr.send(form)
  })
  return { promise, abort: () => xhr.abort() }
}

export type RunUndone = { readonly undone: number; readonly alreadyResolved: number }

/** "Undo changes": every Paper change and row change of one run, in one go (W2.8). */
export async function undoRun(runId: string): Promise<RunUndone | null> {
  const res = await postJson(
    `/api/coach/runs/${encodeURIComponent(runId)}/undo`,
    {},
    {
      credentials: "same-origin",
    },
  )
  return res.ok ? ((await res.json()) as RunUndone) : null
}

export type ResolveBody = {
  readonly mode: "keep" | "undo"
  readonly changeIds?: readonly string[]
  readonly runId?: string
}

/** Keep or Undo of pending changes on one Paper. The server writes the steps. */
export async function resolveChanges(paperId: string, body: ResolveBody): Promise<boolean> {
  const res = await postJson(`/api/paper/${encodeURIComponent(paperId)}/changes`, body, {
    credentials: "same-origin",
  })
  return res.ok
}

/**
 * Approve or Deny of a Proposal. `stale` means the job changed since the Coach read it, and
 * `expired` that the person undid the run it belongs to.
 */
export async function decideProposal(
  proposalId: string,
  decision: "approve" | "deny",
): Promise<ProposalStatus | null> {
  const res = await postJson(
    `/api/coach/proposals/${encodeURIComponent(proposalId)}/${decision}`,
    {},
    { credentials: "same-origin" },
  )
  if (!res.ok && res.status !== 409) return null
  return ((await res.json()) as { status: ProposalStatus }).status
}

export type TailorResult =
  | { readonly kind: "started" | "queued"; readonly chatId: string; readonly paperId: string }
  | { readonly kind: "limit_reached"; readonly resetsAt: Instant }

/** W5.15: a Tailored copy of the CV, linked to the job, with a chat about the job on it. */
export async function tailorForJob(body: {
  readonly chatId: string
  readonly jobId: string
  readonly paperId: string
}): Promise<TailorResult | null> {
  const res = await postJson(
    "/api/coach/tailor",
    { messageId: crypto.randomUUID(), ...body },
    { credentials: "same-origin" },
  )
  if (res.status !== 200 && res.status !== 429) return null
  return (await res.json()) as TailorResult
}
