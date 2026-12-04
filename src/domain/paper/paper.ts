import { z } from "zod"
import { type AggregateRow, defineAggregate } from "../change/index.ts"
import { toNfc } from "../text.ts"
import type { PaperDocJson } from "./json.ts"
import type { PaperKind } from "./templates.ts"

/**
 * The row the dispatcher writes: kind, title and deletion. The document text and its
 * version belong to the step log, so a row command copies `doc` only when it creates a Paper.
 */
export type Paper = AggregateRow & {
  readonly kind: PaperKind
  readonly title: string
  readonly doc: PaperDocJson
}

export const paperAggregate = defineAggregate<Paper>({ name: "paper" })

export const DEFAULT_TITLE = "Untitled paper"

export const PaperTitle = z.string().trim().min(1).max(200).transform(toNfc)
