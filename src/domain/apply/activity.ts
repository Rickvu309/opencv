import type { RowChange } from "../change/index.ts"
import { type Instant, compareInstants } from "../time.ts"
import { type StageId, StageId as StageIdSchema } from "./stages.ts"

/** One line of a job's activity. Copy lives in `web/i18n`. */
export type JobActivity =
  | { readonly kind: "saved"; readonly at: Instant }
  | { readonly kind: "moved"; readonly at: Instant; readonly to: StageId }

/** A receipt's change to one job, with when it was written. */
export type JobReceipt = { readonly at: Instant; readonly change: RowChange }

/**
 * A job's activity, newest first, read from its receipts: the add and each change of stage.
 * A job added before receipts were kept, such as a fixture, still shows when it was saved.
 */
export function jobActivity(receipts: readonly JobReceipt[], createdAt: Instant): JobActivity[] {
  const out: JobActivity[] = []
  for (const { at, change } of receipts) {
    if (change.kind === "created") {
      out.push({ kind: "saved", at })
      continue
    }
    const stage = change.fields.find((f) => f.path === "stage")
    const to = StageIdSchema.safeParse(stage?.after)
    if (to.success) out.push({ kind: "moved", at, to: to.data })
  }
  if (!out.some((a) => a.kind === "saved")) out.push({ kind: "saved", at: createdAt })
  return out.sort((a, b) => compareInstants(b.at, a.at))
}
