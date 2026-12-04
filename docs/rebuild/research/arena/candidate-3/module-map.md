# Module map, candidate 3: bounded contexts, no global registry

Rule of the shape: **one deep module per bounded context, one public entry per module, no module
imports another's internals.** Cross-context needs go through ports declared in `kernel/`.
Browser code may import only `src/<context>/shared.ts` (plus `kernel/`); `scripts/check-web-closure.mjs`
fails if `tsc`'s file list for `tsconfig.web.json` reaches anything else.

```
src/
  kernel/                  shared vocabulary, no behaviour, browser-safe
    ids.ts                 brands (UserId, JobId, PaperId, BlockId, ChangeId, RunId, CommandId, Micros, LocalDate, Instant)
                           + derived-id functions: commandIdFor, sweepCommandId, changeIdFor
    time.ts                Clock, todayIn, daysBetween, startOfDay, weekStart (the only LocalDate<->Instant code)
    text.ts                nfc, foldForSearch, sameText
    ctx.ts                 Actor, Ctx<A>, Db/Tx (opaque), SpendPort, IdempotencyStore, Refusal
    surface.ts             CoachSurface, ToolDef, contract(), CoachKeys, SameKeys, UndoReport
    ports.ts               PaperPort (Apply consumes, Paper provides)

  account/                 ENTRY: index.ts       owns: user prefs (zone, startPage, plan, notify), session -> Visitor
    plans.ts               PLANS table: the one source for quota, billing and the public pricing page
    index.ts               createAccount -> AccountModule { visitor, ctxFor, settings, setPrefs }

  apply/                   ENTRY: index.ts (server) | shared.ts (browser)
    stages.ts              STAGES, ENTRY schemas keyed by StageId (satisfies), StageEntry          [shared]
    model.ts               JobCard, BoardSnapshot, Stamp, CvChip                                    [shared]
    contracts.ts           applyContracts: payload zod + Coach policy per operation                 [shared]
    shared.ts              reduceMove, orderColumn, stampOf, acceptSnapshot (the snap-back rule)    [shared]
    board.ts               PersonBoard / CoachBoard / Receipted / UndoOutcome (types of the facade)
    receipts.ts            field receipts: planUndo, orderForRunUndo (Apply's own undo mechanism)
    sweep.ts               planSweep (pure) ; the write half runs inside board.open()
    ports.ts               PageFetcher, PostExtractor, ApplyDeps
    tools.ts               Coach tools built from contracts (exhaustive over CoachKeys)
    index.ts               createApply -> ApplyModule { open(ctx), surface }
    owns tables: jobs, job_steps, job_interviews, apply_receipts, board_version, apply_idempotency

  paper/                   ENTRY: index.ts (server) | shared.ts (browser)
    shared.ts              ids, CoachOp (zod), SuggestionAttrs/Selector, FitVerdict/FitState,
                           StepBatch/AppendOutcome/StepsSince, holdReducer (composition hold)       [shared]
    steplog.ts             the collab boundary: StepLog invariants (single writer path, replay, prune)
    handle.ts              PersonPaper / CoachPaper / Library (types of the facade)
    tools.ts               Coach tools (hand-written: five tools, not a table)
    index.ts               createPaper -> PaperModule { open(ctx,id), library(ctx), port, surface }
    owns tables: papers, paper_steps, paper_snapshots, paper_fit, coach_changes, paper_idempotency

  coach/                   ENTRY: index.ts (server) | shared.ts (browser). Imports NO other context.
    shared.ts              RunEvent, RunEnvelope(seq), RunState + transition, RUN_CEILING, quotaOf  [shared]
    ledger.ts              usage ledger (implements SpendPort), priceOf, createLedger
    run.ts                 ModelRuntime (real | fake), RunStore, executeRun (worker loop pseudocode)
    index.ts               createCoach({surfaces, ledger,...}) -> CoachModule { open(ctx), worker }
    owns tables: chats, chat_messages, coach_runs, coach_run_events, usage_ledger, files

  site/                    ENTRY: index.ts (server) | shared.ts (browser). No database.
    shared.ts              SITE_PATHS, APP_PREFIXES, SERVER_PREFIXES, PathOverlap proof, parseNext, signInHref [shared]
    content.ts             PageSpec/Block/ClaimSource, LEGACY_VOCAB, auditPages (build gate)
    seo.ts                 planSeo -> head tags, sitemap.xml, robots.txt, per-path headers
    index.ts               createSite -> SiteModule { entry, page, legacy, canonicalHost, seo }
    owns: the prerendered build (dist/site/**), manifest.json, the redirect table

  http/app.ts              THIN ADAPTER: Hono routes, parse -> one facade call -> map result
  compose.ts               the only file that names every context; wiring order = dependency order
  usage/                   caller's view, written first; compiled as part of the proof
  stubs/vendor.d.ts        stand-ins for ProseMirror and Better Auth
```

## Import rules (all mechanically checkable)

| From                                          | May import                                                      |
| --------------------------------------------- | --------------------------------------------------------------- |
| `kernel/*`                                    | nothing outside `kernel/`                                       |
| `<ctx>/shared.ts` and the files it re-exports | `kernel/`, zod                                                  |
| `<ctx>/*` (server)                            | `kernel/`, own folder, `<ctx>/shared.ts`. Never another context |
| `site/content.ts`                             | `apply/shared`, `account/plans` (derive, never retype)          |
| `coach/*`                                     | `kernel/` only; receives `CoachSurface[]`                       |
| `http/app.ts`, `compose.ts`                   | every context's public entry                                    |
| `web/**`                                      | `<ctx>/shared.ts`, `kernel/`                                    |

The one coupling that looks like a cheat and is not: `site/content.ts` imports `apply/shared` so the
landing's stage names come from `STAGES`. That is derive-instead-of-sync, and it is browser-safe.

## Public entry per module

| Module  | Server entry                                           | Browser entry  | What a caller learns                                      |
| ------- | ------------------------------------------------------ | -------------- | --------------------------------------------------------- |
| account | `createAccount().visitor / ctxFor`                     | none           | a cookie becomes a `Ctx`                                  |
| apply   | `apply.open(ctx)` -> `PersonBoard` or `CoachBoard`     | `apply/shared` | one method per operation; receipt, version, replay inside |
| paper   | `paper.open(ctx, id)` -> `PersonPaper` or `CoachPaper` | `paper/shared` | steps, suggestions, fit; the log is private               |
| coach   | `coach.open(ctx)` -> `CoachSession`                    | `coach/shared` | send, tail, stop, answer, undo run, quota                 |
| site    | `site.entry / page / legacy / seo`                     | `site/shared`  | what `/` does, where CTAs go, what SEO emits              |
