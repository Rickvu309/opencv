import type { Auth } from "better-auth"
import type { Db } from "./kernel/ctx"
import { createAccount } from "./account"
import { createApply, type ApplyDeps } from "./apply"
import { createLedger } from "./coach/ledger"
import { createCoach } from "./coach"
import type { ModelRuntime, RunStore } from "./coach/run"
import { createPaper, type FitRenderer } from "./paper"
import { createSite, type SiteManifest } from "./site"

export interface Env {
  readonly db: Db
  readonly auth: Auth
  readonly origin: string
  readonly manifest: SiteManifest
  readonly render: FitRenderer
  readonly model: ModelRuntime
  readonly runs: RunStore
  readonly pages: ApplyDeps["pages"]
  readonly extractor: ApplyDeps["extractor"]
}

/**
 * The ONLY file that knows every context. Wiring order is the dependency order:
 *   ledger -> paper -> apply(paper.port, ledger) -> coach([apply.surface, paper.surface], ledger)
 * Adding a context = one line here; the Coach's tool list and run-undo fan-out come from `surfaces`.
 */
export function compose(env: Env) {
  const account = createAccount({ auth: env.auth })
  const ledger = createLedger(env.db)
  const paper = createPaper({ render: env.render })
  const apply = createApply({ papers: paper.port, pages: env.pages, extractor: env.extractor, spend: ledger })
  const coach = createCoach({ store: env.runs, model: env.model, surfaces: [apply.surface, paper.surface], ledger })
  const site = createSite({ manifest: env.manifest, origin: env.origin })
  return { account, apply, paper, coach, site, db: env.db }
}
export type Modules = ReturnType<typeof compose>
