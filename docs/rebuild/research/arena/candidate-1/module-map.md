# Module map (candidate 1)

One package. Each folder below owns its state and exposes one public entry (`index.ts`, or the single file named). An oxlint `no-restricted-imports` rule forbids imports that reach past a module's public entry, so internals can't be imported from outside. `domain/` imports nothing from `server/`, `web/` or `site/`. `site/` imports nothing from `web/`.

Two write doors exist, and nothing else writes user data:

- **`server/registry.dispatch`** writes rows: jobs, steps, interviews, Paper meta, preferences, waitlist and favorites.
- **`server/paper/steplog`** writes Paper document bodies.

```
src/
  domain/                         pure TypeScript + zod, runs in browser and server
    ids.ts                        branded ids (zod brand = TS brand), deterministic IdSource, deriveCommandId
    time.ts                       LocalDate, Instant, Zone, Clock, weekOf, parseDayMonthYear; the only Date maker
    result.ts                     Result, Refusal (every refusal code)
    routes.ts                     URL ownership on the one origin: APP_PREFIXES, INTERNAL_PREFIXES, LEGACY_REDIRECTS, startPath
    registry.ts                   ALL_COMMANDS: the one command list; CommandName, InputOf<N>
    change/   index.ts            the change kernel: AggregateKind, defineAggregate, diffRow, defineCommand,
                                  CommandSpec, Actor, Effect, Receipt, planUndo, mayUndo
    apply/    index.ts            STAGES (the one stage table), Job aggregate, StageEntry, JobCard,
                                  reduceMove, quiet sweep selection, stamps, column order,
                                  BoardState + decideSnapshot (the snap-back rule), APPLY_COMMANDS
    paper/    index.ts            schema tables (TEXT_BLOCKS / CONTAINER_BLOCKS), Design-in-doc-attrs,
                                  SuggestionTag + BlockSuggestion, CoachOp + planCoachOp, projections
                                  (kept/original), planResolve, FitVerdict vs FitHint, PaperMeta + PAPER_COMMANDS
    coach/    index.ts            RunStatus lifecycle, RunEvent (seq + turn), foldRun, SendOutcome,
                                  ChatScope, PLANS (the one plan table), PRICES, ledger entry, quota week, budget
  server/
    app.ts                        composition root: /health, /api/*, then mountSite (public site + SPA + 404)
    site.ts                       Hono routing for the one origin: host 301s, legacy 301s, `/` decision,
                                  prerendered public pages, /login while signed in, SPA shell, real 404
    pulse.ts                      cross-replica notifications (pg_notify in-tx, LISTEN per replica)
    db/       index.ts            Tx, withUserTx (per-user lock row = board clock)
    registry/ index.ts            dispatch (THE row write door), undoReceipt, undoRun, Repository<A>
    apply/    board.ts            jobRepository, sweepQuiet (own tx, daily), readBoard (pure read), toCard
              capture/            canonical key, guarded fetch, JSON-LD, Haiku extraction (OC-08; not sketched)
    paper/    steplog.ts          THE document write door: appendClientSteps, appendServerSteps, stepsSince
              coach-ops.ts        PAPER_TOOLS (Coach paper tools), resolveSuggestions, papersTouchedBy
              verdict.ts          printDocument (no SPA print route), requestVerdict (coalesced), awaitVerdict
    coach/    tools.ts            CoachTool, commandTool, toolName, strictSchema, buildCatalog, executeTool,
                                  resolveProposal
              run.ts              ModelRuntime (anthropic | fake), sendMessage, workRun (lease), stopRun, tailRun
              ledger.ts           costMicros, recordModelCall, weekSpentMicros
  web/
    lib/commands.ts               CommandClient: send<N>(name, InputOf<N>), undo; the browser's only row writer
    apply/                        board query + TanStack wiring around domain/apply BoardState (not sketched)
    paper/incoming-gate.ts        holds remote steps while composing / after Backspace, then receiveTransaction
    i18n/                         Lingui catalogs + Record<Stage | StepTemplateKey | PerkKey, MessageDescriptor>
  site/                           the KEPT landing, its own Vite entry, prerendered
    pages.ts                      PUBLIC_PAGES manifest (the one list), BLOG_POSTS, SIGN_IN_HREF, publicPaths
    copy-guard.ts                 RETIRED_CLAIMS + findRetiredClaims (build fails on a match)
    prerender.ts                  prerenderSite: HTML per page, 404.html, sitemap.xml, robots.txt
    kept/                         ported archive/v1 components (landing, pricing, about, help, blog), CTAs -> SIGN_IN_HREF
  stubs/                          local .d.ts for prosemirror-* and better-auth (sketch only)
  usage/                          the call sites written first; they typecheck against the sketch
```

## Ownership of state

| State                                                        | Owner (only writer)                                            | Readers                                                    |
| ------------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------- |
| `jobs`, `job_steps`, `job_interviews`                        | `server/registry.dispatch` via `jobRepository`                 | board read, Coach read tools, activity log (from receipts) |
| `papers` meta columns (title, kind, deleted_at, copied_from) | `dispatch` via the paper repository                            | library, job cards (CV chip)                               |
| `papers.doc`, `papers.version`, `paper_steps`, `paper_ops`   | `server/paper/steplog`                                         | editor collab, read_paper, print, verdict                  |
| `paper_snapshots`                                            | `dispatch` effects (`paper.snapshot`) and steplog (periodic)   | Version history, "CV you sent"                             |
| `receipts`                                                   | `dispatch` (same tx as the change)                             | undo, activity log, W5.19 banner, run undo                 |
| `user_clock` (board_version, last_swept_on, quota zone)      | `withUserTx` / `dispatch`                                      | board ack, pulse                                           |
| `coach_runs`, `coach_run_events`, `coach_proposals`          | `server/coach/run` + `tools`                                   | SSE tail, run card                                         |
| `usage_ledger`                                               | `server/coach/ledger.recordModelCall` (Coach, capture, import) | quota, W6.2                                                |
| public HTML, sitemap, robots                                 | `site/prerender` at build time                                 | `server/site`                                              |

## Lists that exist exactly once

`STAGES` (domain/apply/stages.ts), `CLOSED_REASONS`, `ALL_COMMANDS` (domain/registry.ts), `PLANS` + `PRICES` (domain/coach/plans.ts), `TEXT_BLOCKS` / `CONTAINER_BLOCKS` (domain/paper/schema.ts), `PUBLIC_PAGES` (site/pages.ts), `APP_PREFIXES` / `LEGACY_REDIRECTS` (domain/routes.ts). The Coach tool catalog, the Postgres enum, the sitemap, robots.txt and the Hono page routes are all derived from these lists. Two lists stay hand-written: `RETIRED_CLAIMS` (retired vocabulary can't be derived from anything), which is enforced by the build, and the i18n label records, which the compiler forces to be exhaustive.
