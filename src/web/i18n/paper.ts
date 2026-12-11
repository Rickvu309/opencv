import { plural, t } from "@lingui/core/macro"
import type { Fit } from "../../domain/paper/fit.ts"
import type { TemplateId } from "../../domain/paper/templates.ts"

/** The fit meter's words for a FitHint or FitVerdict: "Fits", "Almost full", "2 lines over". */
export function fitLabel(fit: Fit): string {
  if (fit.kind === "fits") return t`Fits`
  if (fit.kind === "almost_full") return t`Almost full`
  return plural(fit.lines, { one: "# line over", other: "# lines over" })
}

/** A template's name in the Format menu, the phone sheet and the composer's Writing settings. */
export function templateLabel(id: TemplateId): string {
  if (id === "modern") return t`Modern`
  if (id === "compact") return t`Compact`
  return t`Classic`
}
