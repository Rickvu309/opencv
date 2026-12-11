import { WritingLength } from "../../domain/coach/writing.ts"
import { sql } from "drizzle-orm"
import { Hono } from "hono"
import type { Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { streamSSE } from "hono/streaming"
import { z } from "zod"
import { type StoredEvent, isFinished } from "../../domain/coach/events.ts"
import { uuidV5 } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { usageLedger } from "../db/schema/coach.ts"
import { userClock } from "../db/schema/core.ts"
import { COACH_SEND_RATE, slidingWindow, uploads } from "../rate-limit.ts"
import type { ApiDeps } from "../registry/http.ts"
import { MAX_FILE_BYTES, fileChips, isMediaType, saveFile } from "./attachments.ts"
import { decideProposal } from "./proposals.ts"
import {
  type CoachDeps,
  answerQuestion,
  listChats,
  readChat,
  runEvents,
  runOwner,
  sendMessage,
  stopRun,
} from "./run.ts"
import { usageFor } from "./ledger.ts"
import { personClock, tailorForJob } from "./tailor.ts"

const SendBody = z.strictObject({
  messageId: z.uuid(),
  text: z.string().trim().min(1).max(8_000),
  fileIds: z.array(z.uuid()).max(5).default([]),
  context: z
    .strictObject({
      paperId: z.uuid().optional(),
      selection: z.string().trim().min(1).max(2_000).optional(),
      jobNumbers: z.array(z.number().int().positive()).max(5).optional(),
      writing: z.strictObject({ length: WritingLength }).optional(),
    })
    .optional(),
})
const AnswerBody = z.strictObject({
  questionId: z.string().min(1),
  text: z.string().trim().min(1).max(2_000),
  optionId: z.string().max(40).optional(),
})
const TailorBody = z.strictObject({
  messageId: z.uuid(),
  chatId: z.uuid(),
  jobId: z.uuid(),
  paperId: z.uuid(),
})
const ChatId = z.uuid()
const TICK_MS = 15_000

export function coachRoutes(
  deps: ApiDeps & CoachDeps,
  options: { devRoutes?: boolean } = {},
): Hono {
  const api = new Hono()
  const json = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ code: "too_large" }, 413) })
  const sendLimited = slidingWindow(COACH_SEND_RATE)

  api.get("/coach/chats", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const paperId = z.uuid().safeParse(c.req.query("paperId"))
    return c.json({
      chats: await listChats(deps.db, userId, paperId.success ? paperId.data : undefined),
    })
  })

  api.get("/coach/chats/:chatId", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const chatId = ChatId.safeParse(c.req.param("chatId"))
    const chat = chatId.success ? await readChat(deps.db, userId, chatId.data) : null
    if (!chat) return c.json({ code: "not_found" }, 404)
    const fileIds = [...new Set(chat.items.flatMap((item) => item.message.fileIds))]
    const chips = await fileChips(deps.db, userId, fileIds)
    return c.json({
      chat: chat.chat,
      items: chat.items.map(({ message: { fileIds: ids, ...message }, run }) => ({
        message: { ...message, files: chips.filter((chip) => ids.includes(chip.id)) },
        run,
      })),
    })
  })

  api.post("/coach/chats/:chatId/messages", json, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const chatId = ChatId.safeParse(c.req.param("chatId"))
    const body = SendBody.safeParse(await c.req.json().catch(() => null))
    if (!chatId.success || !body.success) return c.json({ code: "schema" }, 400)
    const now = Date.now()
    const retryAt = sendLimited(userId, now)
    if (retryAt) return c.json({ kind: "too_fast", retryAfterMs: retryAt - now }, 429)
    const res = await sendMessage(deps, userId, chatId.data, body.data)
    if (res.kind === "not_found") return c.json({ code: "not_found" }, 404)
    if (res.kind === "limit_reached") return c.json(res, 429)
    return c.json(res)
  })

  api.get("/coach/usage", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const { zone: _, ...usage } = await usageFor(deps.db, userId, systemClock().now)
    return c.json(usage)
  })

  api.post("/coach/runs/:runId/stop", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const stopped = await stopRun(deps, userId, c.req.param("runId"))
    return stopped ? c.json({ ok: true }) : c.json({ code: "not_found" }, 404)
  })

  api.post("/coach/runs/:runId/answer", json, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const body = AnswerBody.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ code: "schema" }, 400)
    const answered = await answerQuestion(deps, userId, c.req.param("runId"), body.data)
    return answered ? c.json({ ok: true }) : c.json({ code: "out_of_date" }, 409)
  })

  api.post("/coach/proposals/:proposalId/:decision{approve|deny}", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const proposalId = z.uuid().safeParse(c.req.param("proposalId"))
    if (!proposalId.success) return c.json({ code: "not_found" }, 404)
    const decided = await decideProposal(
      deps.db,
      userId,
      proposalId.data,
      c.req.param("decision") as "approve" | "deny",
      await personClock(deps.db, userId),
    )
    if (!decided) return c.json({ code: "not_found" }, 404)
    return c.json(
      decided,
      decided.status === "stale" || decided.status === "expired"
        ? 409
        : decided.refusal
          ? 422
          : 200,
    )
  })

  api.post("/coach/tailor", json, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const body = TailorBody.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ code: "schema" }, 400)
    const res = await tailorForJob(deps, userId, body.data)
    if (res.kind === "refused") return c.json(res.refusal, 422)
    if (res.kind === "limit_reached") return c.json(res, 429)
    if (res.kind === "not_found") return c.json({ code: "not_found" }, 404)
    return c.json(res)
  })

  /**
   * Replays a run's stored events after `Last-Event-ID`, then tails new ones as the pulse
   * announces them, with a re-read every 15 seconds in case a notice was lost. It closes after
   * the run's last event.
   */
  api.get("/coach/runs/:runId/events", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const runId = c.req.param("runId")
    const owner = await runOwner(deps.db, runId)
    if (!owner || owner.userId !== userId) return c.json({ code: "not_found" }, 404)
    const after = Number(c.req.header("last-event-id") ?? c.req.query("after") ?? -1)
    let sent = Number.isInteger(after) ? after : -1
    return streamSSE(c, async (stream) => {
      let reading = Promise.resolve()
      let ended = false
      const read = () => {
        reading = reading.then(async () => {
          if (ended || stream.aborted) return
          for (const e of await runEvents(deps.db, runId, sent)) {
            await stream.writeSSE({ event: "run", id: String(e.seq), data: JSON.stringify(e) })
            sent = e.seq
            if (endsStream(e)) ended = true
          }
          if (!ended) {
            const now = await runOwner(deps.db, runId)
            // A run that ended before its last event was written (a lost worker) still closes.
            if (
              now &&
              isFinished(now.status) &&
              (await runEvents(deps.db, runId, sent)).length === 0
            ) {
              ended = true
            }
          }
        })
        return reading
      }
      const unsubscribe = deps.pulses.subscribe(userId, (pulse) => {
        if (pulse.kind === "run" && pulse.runId === runId && pulse.seq > sent) void read()
      })
      stream.onAbort(unsubscribe)
      await read()
      while (!ended && !stream.aborted) {
        await stream.sleep(TICK_MS)
        await read()
      }
      unsubscribe()
    })
  })

  // Counts streamed bytes too, so a chunked body without Content-Length stops at the cap.
  const upload = bodyLimit({
    maxSize: MAX_FILE_BYTES + 64 * 1024,
    onError: (c) => c.json({ code: "too_large" }, 413),
  })

  api.post("/coach/files", uploads, upload, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const form = await c.req.parseBody().catch(() => null)
    const file = form?.file
    if (!(file instanceof File)) return c.json({ code: "schema" }, 400)
    if (file.size > MAX_FILE_BYTES) return c.json({ code: "too_large" }, 413)
    if (!isMediaType(file.type)) return c.json({ code: "unsupported" }, 415)
    const chip = await saveFile(deps.db, deps.store, userId, {
      name: file.name,
      mediaType: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })
    return c.json(chip)
  })

  if (options.devRoutes) {
    /**
     * Lanes put a person at the Weekly limit by recording spend, never through a real model.
     * `holdMicros` adds a live hold, like a reply streaming in another tab.
     */
    api.post("/dev/coach/usage", json, async (c) => {
      const userId = await deps.identify(c.req.raw)
      if (!userId) return unauthenticated(c)
      const body = z
        .strictObject({
          costMicros: z.number().int().positive(),
          holdMicros: z.number().int().positive().optional(),
        })
        .safeParse(await c.req.json().catch(() => null))
      if (!body.success) return c.json({ code: "schema" }, 400)
      if (body.data.holdMicros) {
        const hold = {
          [`dev:${crypto.randomUUID()}`]: {
            micros: body.data.holdMicros,
            until: new Date(Date.now() + 15 * 60_000).toISOString(),
          },
        }
        await deps.db
          .insert(userClock)
          .values({ userId, limitHolds: hold })
          .onConflictDoUpdate({
            target: userClock.userId,
            set: { limitHolds: sql`${userClock.limitHolds} || ${JSON.stringify(hold)}::jsonb` },
          })
      }
      await deps.db.insert(usageLedger).values({
        id: uuidV5(`dev_usage:${userId}:${crypto.randomUUID()}`),
        userId,
        purpose: "coach",
        model: "fake",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: body.data.costMicros,
      })
      return c.json({ ok: true })
    })
  }

  return api
}

const endsStream = (e: StoredEvent) => e.event.t === "done" || e.event.t === "error"

function unauthenticated(c: Context) {
  return c.json({ code: "unauthenticated" }, 401)
}
