import type { SQLWrapper } from "drizzle-orm"
import type { AggregateKind, AggregateRow, Slice } from "../../domain/change/index.ts"
import type { Refusal } from "../../domain/result.ts"
import type { Instant } from "../../domain/time.ts"
import { favoriteRepository } from "../account/favorites.ts"
import { prefsRepository, waitlistRepository } from "../account/repositories.ts"
import { jobRepository } from "../apply/jobs.ts"
import type { LockedTx, Tx } from "../db/user-tx.ts"
import { paperRepository } from "../paper/papers.ts"
import { projectRepository } from "../project/projects.ts"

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
  /** Refuses a parsed input that points at a row of another aggregate the person can't use. */
  refuse?(tx: Tx, command: string, input: unknown): Promise<Refusal | null>
  /** A rule that needs other rows, such as a unique link, checked inside the person's lock. */
  refuseNext?(tx: Tx, before: Slice<A>, next: Slice<A>): Promise<Refusal | null>
  /** Work on another table that must happen inside the person's lock, before the row writes. */
  beforeWrites?(tx: LockedTx, before: Slice<A>, next: Slice<A>, now: Instant): Promise<void>
}

export type AnyRepository = Repository<AggregateRow>

const REPOSITORIES = [
  favoriteRepository,
  prefsRepository,
  waitlistRepository,
  paperRepository,
  jobRepository,
  projectRepository,
] as unknown as readonly AnyRepository[]

export function repositoryFor(aggregate: string): AnyRepository {
  const repo = REPOSITORIES.find((r) => r.kind.name === aggregate)
  if (!repo) throw new Error(`no repository for aggregate ${aggregate}`)
  return repo
}
