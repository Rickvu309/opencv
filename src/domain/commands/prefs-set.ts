import { z } from "zod"
import { type AggregateRow, defineAggregate, defineCommand } from "../change/index.ts"
import { err, ok } from "../result.ts"
import { START_PAGES, type StartPage } from "../routes.ts"
import { Zone } from "../time.ts"

/** A person has one preferences row, addressed by this id inside their own data. */
export const PREFS_ID = "prefs"

/** W6.1. The Weekly limit keeps counting in the old zone until the week ends. */
export type Prefs = AggregateRow & {
  readonly timeZone: Zone
  readonly startPage: StartPage
  readonly notifyEmail: boolean
  readonly notifyBrowser: boolean
}

export const prefsAggregate = defineAggregate<Prefs>({ name: "prefs" })

export const PrefsPatch = z
  .strictObject({
    timeZone: Zone.optional(),
    startPage: z.enum(START_PAGES).optional(),
    notifyEmail: z.boolean().optional(),
    notifyBrowser: z.boolean().optional(),
  })
  .refine((patch) => Object.values(patch).some((v) => v !== undefined), {
    message: "Change at least one preference",
  })
export type PrefsPatch = z.infer<typeof PrefsPatch>

export const prefsSet = defineCommand({
  name: "prefs.set",
  aggregate: prefsAggregate,
  input: PrefsPatch,
  coach: { tool: "never" },
  locate: () => [PREFS_ID],
  run(slice, input) {
    const row = slice.get(PREFS_ID)
    if (!row) return err({ code: "not_found" })
    const next: Prefs = {
      ...row,
      timeZone: input.timeZone ?? row.timeZone,
      startPage: input.startPage ?? row.startPage,
      notifyEmail: input.notifyEmail ?? row.notifyEmail,
      notifyBrowser: input.notifyBrowser ?? row.notifyBrowser,
    }
    const same = (Object.keys(input) as (keyof PrefsPatch)[]).every((k) => next[k] === row[k])
    return ok({ next: same ? new Map() : new Map([[PREFS_ID, next]]), result: null })
  },
})
