import { createHash, randomInt, timingSafeEqual } from "node:crypto"
import { and, eq, isNull, sql } from "drizzle-orm"
import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"
import type { Actor } from "../../domain/change/index.ts"
import { planOf } from "../../domain/coach/plans.ts"
import { DeleteAccountInput } from "../../domain/commands/account-delete.ts"
import { PREFS_ID, type Prefs, prefsAggregate } from "../../domain/commands/prefs-set.ts"
import {
  WAITLIST_ID,
  WaitlistEmail,
  type WaitlistEntry,
  waitlistAggregate,
} from "../../domain/commands/waitlist-join.ts"
import { stableStringify } from "../../domain/ids.ts"
import { DEFAULT_START_PAGE, START_PAGES } from "../../domain/routes.ts"
import {
  DEFAULT_ZONE,
  Zone,
  dateFromInstant,
  instantFromDate,
  localDateOf,
  systemClock,
} from "../../domain/time.ts"
import type { BetterAuth } from "../auth.ts"
import type { FileStore } from "../coach/attachments.ts"
import { user, waitlist } from "../db/schema/account.ts"
import { buildExport } from "../jobs/export.ts"
import { changeEmailIdentifier, deleteAccount, photoKey } from "../jobs/delete-account.ts"
import type { RenderJobs } from "../jobs/render.ts"
import type { Mailer } from "../mail.ts"
import { dispatch } from "../registry/dispatch.ts"
import type { ApiDeps } from "../registry/http.ts"
import type { Repository } from "../registry/repositories.ts"

/** `prefs.set` reads and writes the preference columns of the person's own `user` row. */
export const prefsRepository: Repository<Prefs> = {
  kind: prefsAggregate,
  async load(tx, ids) {
    if (!ids.includes(PREFS_ID)) return new Map()
    const [row] = await tx.db.select().from(user).where(eq(user.id, tx.userId))
    if (!row) return new Map()
    const zone = Zone.safeParse(row.timeZone)
    const prefs: Prefs = {
      id: PREFS_ID,
      version: row.version,
      deletedAt: null,
      timeZone: zone.success ? zone.data : DEFAULT_ZONE,
      startPage: START_PAGES.find((p) => p === row.startPage) ?? DEFAULT_START_PAGE,
      notifyEmail: row.notifyEmail ?? true,
      notifyBrowser: row.notifyBrowser ?? true,
    }
    return new Map([[PREFS_ID, prefs]])
  },
  writes(tx, _before, next) {
    return [...next.values()].map((p) =>
      tx.db
        .update(user)
        .set({
          timeZone: p.timeZone,
          startPage: p.startPage,
          notifyEmail: p.notifyEmail,
          notifyBrowser: p.notifyBrowser,
          version: sql`${user.version} + 1`,
          updatedAt: sql`now()`,
        })
        .where(eq(user.id, tx.userId)),
    )
  },
}

export const waitlistRepository: Repository<WaitlistEntry> = {
  kind: waitlistAggregate,
  async load(tx, ids) {
    if (!ids.includes(WAITLIST_ID)) return new Map()
    const [row] = await tx.db.select().from(waitlist).where(eq(waitlist.userId, tx.userId))
    if (!row) return new Map()
    const entry: WaitlistEntry = {
      id: WAITLIST_ID,
      version: row.version,
      deletedAt: row.deletedAt ? instantFromDate(row.deletedAt) : null,
      email: row.email,
      joinedAt: instantFromDate(row.joinedAt),
    }
    return new Map([[WAITLIST_ID, entry]])
  },
  writes(tx, _before, next) {
    return [...next.values()].map((w) => {
      const values = {
        email: w.email,
        joinedAt: dateFromInstant(w.joinedAt),
        deletedAt: w.deletedAt ? dateFromInstant(w.deletedAt) : null,
        updatedAt: sql`now()`,
      }
      return tx.db
        .insert(waitlist)
        .values({ userId: tx.userId, version: 1, ...values })
        .onConflictDoUpdate({
          target: waitlist.userId,
          set: { ...values, version: sql`${waitlist.version} + 1` },
        })
    })
  },
}

/** What Settings shows: the person, their Plan, their preferences and their Waitlist spot. */
export type AccountView = {
  readonly name: string
  readonly email: string
  readonly image: string | null
  readonly plan: "free" | "pro"
  readonly prefs: Omit<Prefs, "id" | "deletedAt">
  readonly waitlist: { readonly email: string } | null
}

export type AccountDeps = ApiDeps & {
  readonly better: BetterAuth
  readonly mailer: Mailer
  readonly store: FileStore
  readonly renders?: RenderJobs
  readonly forget?: readonly ((userId: string) => Promise<void>)[]
}

const CODE_TTL_MS = 300_000
const CODE_RESEND_MS = 60_000
const CODE_ATTEMPTS = 3
const PHOTO_BYTES = 5 * 1024 * 1024
const PHOTO_TYPES = {
  "image/png": [0x89, 0x50],
  "image/jpeg": [0xff, 0xd8],
  "image/webp": [0x52, 0x49],
}

const PendingEmail = z.object({
  email: z.string(),
  hash: z.string(),
  attempts: z.number(),
  sentAt: z.number(),
})

const hashCode = (code: string) => createHash("sha256").update(code).digest("hex")

function sniffPhoto(bytes: Uint8Array): keyof typeof PHOTO_TYPES | null {
  const found = Object.entries(PHOTO_TYPES).find(([, [a, b]]) => bytes[0] === a && bytes[1] === b)
  return (found?.[0] as keyof typeof PHOTO_TYPES | undefined) ?? null
}

export function accountRoutes(deps: AccountDeps): Hono {
  const api = new Hono()
  const json = bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ code: "too_large" }, 413) })
  const internal = async () => (await deps.better.$context).internalAdapter

  api.get("/account", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const [row] = await deps.db.select().from(user).where(eq(user.id, userId))
    const [spot] = await deps.db
      .select({ email: waitlist.email })
      .from(waitlist)
      .where(and(eq(waitlist.userId, userId), isNull(waitlist.deletedAt)))
    if (!row) return c.json({ code: "unauthenticated" }, 401)
    const zone = Zone.safeParse(row.timeZone)
    const view: AccountView = {
      name: row.name,
      email: row.email,
      image: row.image,
      plan: planOf(row.plan),
      prefs: {
        version: row.version,
        timeZone: zone.success ? zone.data : DEFAULT_ZONE,
        startPage: START_PAGES.find((p) => p === row.startPage) ?? DEFAULT_START_PAGE,
        notifyEmail: row.notifyEmail ?? true,
        notifyBrowser: row.notifyBrowser ?? true,
      },
      waitlist: spot ?? null,
    }
    return c.json(view)
  })

  /** `waitlist.join` through the dispatcher, then the one confirmation email. */
  api.post("/account/waitlist", json, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const actor: Actor = { kind: "person", userId }
    const body: unknown = await c.req.json().catch(() => null)
    const res = await dispatch(deps.db, "waitlist.join", body, actor, systemClock())
    if (!res.ok) return c.json(res.error, res.error.code === "schema" ? 400 : 409)
    const { response, replayed } = res.value
    const joined = (response.result as { joined?: boolean } | null)?.joined === true
    const input = WaitlistEmail.safeParse((body as { input?: { email?: unknown } }).input?.email)
    if (joined && !replayed && input.success) {
      await deps.mailer.send({
        to: input.data,
        subject: "You're on the Pro waitlist",
        text: "Thanks for waiting. We'll email you once, when your spot is ready. Keep using Free until then.",
      })
    }
    return c.body(stableStringify(response), 200, { "content-type": "application/json" })
  })

  api.post("/account/email/code", json, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const email = WaitlistEmail.safeParse((await c.req.json().catch(() => null))?.email)
    if (!email.success) return c.json({ code: "schema" }, 400)
    const next = email.data.toLowerCase()
    const adapter = await internal()
    const [me] = await deps.db.select({ email: user.email }).from(user).where(eq(user.id, userId))
    if (me?.email.toLowerCase() === next) return c.json({ code: "same_email" }, 409)
    if (await adapter.findUserByEmail(next)) return c.json({ code: "email_taken" }, 409)

    const identifier = changeEmailIdentifier(userId)
    const now = Date.now()
    const prior = await adapter.findVerificationValue(identifier)
    const pending = prior ? PendingEmail.safeParse(JSON.parse(prior.value)) : null
    if (pending?.success && now - pending.data.sentAt < CODE_RESEND_MS) {
      return c.json(
        { code: "limit_reached", waitMs: CODE_RESEND_MS - (now - pending.data.sentAt) },
        429,
      )
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
    await adapter.deleteVerificationByIdentifier(identifier)
    await adapter.createVerificationValue({
      identifier,
      value: JSON.stringify({ email: next, hash: hashCode(code), attempts: 0, sentAt: now }),
      expiresAt: new Date(now + CODE_TTL_MS),
    })
    await deps.mailer.send({
      to: next,
      subject: `Your opencv code is ${code}`,
      text: `Enter ${code} in Settings to make this your opencv email. It works for 5 minutes.\n\nIf you didn't ask for it, you can ignore this email.`,
    })
    return c.json({ sentTo: next })
  })

  api.post("/account/email", json, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const body = z
      .object({ code: z.string().regex(/^\d{6}$/) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ code: "schema" }, 400)
    const adapter = await internal()
    const identifier = changeEmailIdentifier(userId)
    const prior = await adapter.findVerificationValue(identifier)
    const pending = prior ? PendingEmail.safeParse(JSON.parse(prior.value)) : null
    if (!prior || !pending?.success || prior.expiresAt.getTime() < Date.now()) {
      return c.json({ code: "expired" }, 410)
    }
    const given = Buffer.from(hashCode(body.data.code))
    if (!timingSafeEqual(given, Buffer.from(pending.data.hash))) {
      const attempts = pending.data.attempts + 1
      if (attempts >= CODE_ATTEMPTS) await adapter.deleteVerificationByIdentifier(identifier)
      else {
        await adapter.updateVerificationByIdentifier(identifier, {
          value: JSON.stringify({ ...pending.data, attempts }),
        })
      }
      return c.json({ code: attempts >= CODE_ATTEMPTS ? "expired" : "wrong_code" }, 400)
    }
    if (await adapter.findUserByEmail(pending.data.email)) {
      return c.json({ code: "email_taken" }, 409)
    }
    await adapter.updateUser(userId, { email: pending.data.email, emailVerified: true })
    await adapter.deleteVerificationByIdentifier(identifier)
    return c.json({ email: pending.data.email })
  })

  api.post(
    "/account/photo",
    bodyLimit({
      maxSize: PHOTO_BYTES + 64 * 1024,
      onError: (c) => c.json({ code: "too_large" }, 413),
    }),
    async (c) => {
      const userId = await deps.identify(c.req.raw)
      if (!userId) return c.json({ code: "unauthenticated" }, 401)
      const form = await c.req.parseBody().catch(() => null)
      const file = form?.file
      if (!(file instanceof File)) return c.json({ code: "schema" }, 400)
      if (file.size > PHOTO_BYTES) return c.json({ code: "too_large" }, 413)
      const bytes = new Uint8Array(await file.arrayBuffer())
      const type = sniffPhoto(bytes)
      if (!type) return c.json({ code: "unsupported" }, 415)
      const id = crypto.randomUUID()
      const [me] = await deps.db.select({ image: user.image }).from(user).where(eq(user.id, userId))
      await deps.store.put(`photos/${userId}/${id}`, bytes, type)
      const image = `/api/account/photo/${id}`
      await (await internal()).updateUser(userId, { image })
      const old = photoKey(userId, me?.image ?? null)
      if (old) await deps.store.delete(old)
      return c.json({ image })
    },
  )

  api.get("/account/photo/:id", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const key = photoKey(userId, `/api/account/photo/${c.req.param("id")}`)
    const bytes = key ? await deps.store.get(key).catch(() => null) : null
    if (!bytes) return c.json({ code: "not_found" }, 404)
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": sniffPhoto(bytes) ?? "application/octet-stream",
      "cache-control": "private, max-age=31536000, immutable",
    })
  })

  api.get("/account/export", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const renders = deps.renders
    if (!renders) return c.json({ code: "unavailable" }, 503)
    const bytes = await buildExport({ db: deps.db, pdf: (p) => renders.pdf(p) }, userId)
    const day = localDateOf(systemClock().now, DEFAULT_ZONE)
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="opencv-export-${day}.zip"`,
      "cache-control": "no-store",
    })
  })

  /** W6.5. Logs the browser out, then deletes everything the person had. */
  api.post("/account/delete", json, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const body = DeleteAccountInput.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ code: "schema" }, 400)
    const out = await deps.better.api.signOut({ headers: c.req.raw.headers, returnHeaders: true })
    await deleteAccount(
      { db: deps.db, store: deps.store, mailer: deps.mailer, forget: deps.forget ?? [] },
      userId,
    )
    for (const cookie of out.headers.getSetCookie())
      c.header("set-cookie", cookie, { append: true })
    return c.json({ deleted: true })
  })

  return api
}
