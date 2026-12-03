import type { SQLWrapper } from "drizzle-orm"
import type { AggregateKind, AggregateRow, Slice } from "../../domain/change/index.ts"
import { favoriteRepository } from "../account/favorites.ts"
import type { Tx } from "../db/user-tx.ts"
import { noteRepository } from "../demo/note.ts"
import { paperRepository } from "../paper/papers.ts"

/** How the dispatcher loads and saves one aggregate. Every query filters by `tx.userId`. */
export interface Repository<A extends AggregateRow> {
  readonly kind: AggregateKind<A>
  /** The rows with these ids, retired rows included, so undo can see them. */
  load(tx: Tx, ids: readonly string[]): Promise<Map<string, A>>
  /**
   * The statements that insert rows missing from `before` and update the rest, bumping their
   * `version`. The dispatcher sends them with the receipt as one statement.
   */
  writes(tx: Tx, before: Slice<A>, next: Slice<A>): SQLWrapper[]
}

export type AnyRepository = Repository<AggregateRow>

const REPOSITORIES = [
  noteRepository,
  favoriteRepository,
  paperRepository,
] as unknown as readonly AnyRepository[]

export function repositoryFor(aggregate: string): AnyRepository {
  const repo = REPOSITORIES.find((r) => r.kind.name === aggregate)
  if (!repo) throw new Error(`no repository for aggregate ${aggregate}`)
  return repo
}
