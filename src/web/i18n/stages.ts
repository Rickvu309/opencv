import { t } from "@lingui/core/macro"
import type { StageId } from "../../domain/apply/stages.ts"

/** Kept apart from apply.ts so the Coach panel can name a stage without loading the board's copy. */
export const STAGE_LABELS: Record<StageId, string> = {
  not_now: t`Not now`,
  maybe: t`Maybe?`,
  applied: t`Applied`,
  interview: t`Interview`,
  offer: t`Offer`,
  closed: t`Closed`,
}
