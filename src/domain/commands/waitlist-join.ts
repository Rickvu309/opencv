import { z } from "zod"
import { type AggregateRow, defineAggregate, defineCommand } from "../change/index.ts"
import { ok } from "../result.ts"
import type { Instant } from "../time.ts"

/** A person is on Pro's Waitlist at most once, addressed by this id inside their own data. */
export const WAITLIST_ID = "waitlist"

export type WaitlistEntry = AggregateRow & {
  /** Where the one "your spot is ready" email goes. It may differ from the log-in email. */
  readonly email: string
  readonly joinedAt: Instant
}

export const waitlistAggregate = defineAggregate<WaitlistEntry>({ name: "waitlist" })

export const WaitlistEmail = z.string().trim().max(320).pipe(z.email())

/**
 * W6.7 and W6.9. `joined` is true only when this call put the person on the Waitlist, so a
 * repeat or an email change sends no second confirmation.
 */
export const waitlistJoin = defineCommand({
  name: "waitlist.join",
  aggregate: waitlistAggregate,
  input: z.strictObject({ email: WaitlistEmail }),
  coach: { tool: "never" },
  locate: () => [WAITLIST_ID],
  run(slice, input, ctx) {
    const row = slice.get(WAITLIST_ID)
    const live = row && !row.deletedAt ? row : null
    if (live?.email === input.email) return ok({ next: new Map(), result: { joined: false } })
    const next: WaitlistEntry = live
      ? { ...live, email: input.email }
      : {
          id: WAITLIST_ID,
          version: row?.version ?? 0,
          deletedAt: null,
          email: input.email,
          joinedAt: ctx.clock.now,
        }
    return ok({ next: new Map([[WAITLIST_ID, next]]), result: { joined: !live } })
  },
})
