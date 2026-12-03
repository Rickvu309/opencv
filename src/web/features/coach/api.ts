import { useQuery, useQueryClient } from "@tanstack/react-query"
import { getRouteApi } from "@tanstack/react-router"
import { type RunStatus, type RunView, isFinished } from "../../../domain/coach/events.ts"
import type { WeeklyUsage } from "../../../domain/coach/limit.ts"
import type { PlanId } from "../../../domain/coach/plans.ts"
import type { Instant } from "../../../domain/time.ts"
import { personFetch, personKey, postJson } from "../../lib/session.ts"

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
  readonly updatedAt: Instant
}

export type ChatMessage = {
  readonly id: string
  readonly text: string
  readonly files: readonly FileChip[]
  readonly createdAt: Instant
}

export type ChatRun = { readonly id: string; readonly status: RunStatus; readonly view: RunView }

export type ChatItem = { readonly message: ChatMessage; readonly run: ChatRun | null }

export type ChatDetail = {
  readonly chat: { readonly id: string; readonly title: string; readonly createdAt: Instant }
  readonly items: readonly ChatItem[]
}

export type CoachUsage = WeeklyUsage & { readonly plan: PlanId }

export type SendResult =
  | { readonly kind: "started"; readonly runId: string }
  | { readonly kind: "queued" }
  | { readonly kind: "limit_reached"; readonly resetsAt: Instant }

const appRoute = getRouteApi("/_app")

export function useMe() {
  return appRoute.useRouteContext().me
}

export const chatsKey = (me: string) => personKey(me, "coach", "chats")
export const chatKey = (me: string, chatId: string) => personKey(me, "coach", "chat", chatId)
export const usageKey = (me: string) => personKey(me, "coach", "usage")

async function json<T>(res: Response, path: string): Promise<T> {
  if (!res.ok) throw new Error(`${path} ${res.status}`)
  return (await res.json()) as T
}

export function useChats(enabled = true) {
  const me = useMe()
  return useQuery({
    queryKey: chatsKey(me.id),
    queryFn: async () => {
      const path = "/api/coach/chats"
      return (await json<{ chats: ChatSummary[] }>(await personFetch(me.id, path), path)).chats
    },
    enabled,
    staleTime: 10_000,
  })
}

export function useChat(chatId: string) {
  const me = useMe()
  return useQuery({
    queryKey: chatKey(me.id, chatId),
    queryFn: async (): Promise<ChatDetail | null> => {
      const path = `/api/coach/chats/${encodeURIComponent(chatId)}`
      const res = await personFetch(me.id, path)
      if (res.status === 404) return null
      return json<ChatDetail>(res, path)
    },
    // A queued message gets its run when the working one ends; look again until it has one.
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? []
      const waiting = items.some((i) => i.run === null)
      const live = items.some((i) => i.run !== null && !isFinished(i.run.status))
      return waiting && !live ? 1500 : false
    },
  })
}

export function useUsage() {
  const me = useMe()
  return useQuery({
    queryKey: usageKey(me.id),
    queryFn: async () => {
      const path = "/api/coach/usage"
      return json<CoachUsage>(await personFetch(me.id, path), path)
    },
    staleTime: 30_000,
  })
}

/** Sends a message. A 429 marks the Weekly limit reached in the cached usage. */
export function useSendMessage() {
  const me = useMe()
  const client = useQueryClient()
  return async (
    chatId: string,
    body: { messageId: string; text: string; fileIds?: string[] },
  ): Promise<SendResult> => {
    const res = await postJson(`/api/coach/chats/${encodeURIComponent(chatId)}/messages`, body, {
      credentials: "same-origin",
    })
    if (res.status !== 200 && res.status !== 429) throw new Error(`send ${res.status}`)
    const result = (await res.json()) as SendResult
    if (result.kind === "limit_reached") {
      client.setQueryData<CoachUsage>(usageKey(me.id), (u) =>
        u ? { ...u, reached: true, percent: 100, resetsAt: result.resetsAt } : u,
      )
    }
    void client.invalidateQueries({ queryKey: chatsKey(me.id) })
    return result
  }
}

export const stopRun = (runId: string) =>
  postJson(`/api/coach/runs/${encodeURIComponent(runId)}/stop`, {}, { credentials: "same-origin" })

export const answerQuestion = (runId: string, questionId: string, text: string) =>
  postJson(
    `/api/coach/runs/${encodeURIComponent(runId)}/answer`,
    { questionId, text },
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
