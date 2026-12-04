# Candidate 2 module map: one global typed registry

Layout is by **context** (knowledge ownership), not by layer. The plan's `domain/server/web` split is kept only as the outer shell (`server/`, `web/`); the plan's `domain/commands/` folder (one file per command, all contexts mixed) is dissolved into each context's `commands.ts`, because it contradicts the plan's own file-boundary rule (defect D-24).

```
src/
  registry.ts        THE aggregate. Only file that imports every context. Exports REGISTRY, CommandName, InputOf, ResultOf,
                     Outcome, Dispatcher, CallOpts, COACH_TOOLS.
  index.ts           Public entry for server and web: REGISTRY, COACH_TOOLS and the types above. Nothing else.

  core/              No imports from any context. Shared by all. Pure.
    ids.ts           Every branded id (zod brand) + Json. One list.
    time.ts          LocalDate, Instant, Zone, Clock, todayIn, daysBetween, localDateOf, quotaWeek, instantFromWallTime.
                     The ONLY place a LocalDate becomes a Date.
    command.ts       defineCommand | defineStream | defineQuery | defineIntrinsic, commandMap, Actor, Write, Effect, Receipt,
                     Refusal, CoachExposure. The contract of the spine.
    undo.ts          planUndo, planRunUndo, Probe. The one undo; per-effect-kind guards.
    receipts.ts      receipt.undo, receipt.undoRun, receipt.markSeen (intrinsic: body lives in server/dispatch.ts).
    tools.ts         toolsFrom(registry) -> ToolSpec[], verdictFor, Proposal, ToolOutcome. Coach tools are derived, never listed.
    routes.ts        ROUTES, APP_PREFIXES, SERVER_PREFIXES, START_PAGES. Every URL the product owns, once.

  apply/             Public entry: index.ts. Exports applyCommands, the stage table, Job/JobCard/BoardSnapshot, order/stamps,
                     snapshot rule (decideSnapshot/applyAck/viewOf), sweepCommandId.
    stages.ts        STAGES table; StageId, StageEntry (type AND zod) derived from it; QUIET_STAGES derived.
    job.ts           Job, JobCard, BoardSnapshot, Step, InterviewRound.
    order.ts         orderColumn, nextDated, stampOf, thresholds.
    commands.ts      job.move, job.addMany, job.edit, job.linkCv, job.delete, job.sweepQuiet, board.read, job.read (+ same-pattern rest).
    sweep.ts         planSweep (pure), sweepCommandId.
    board-client.ts  decideSnapshot, applyAck (gap detection), viewOf (draft overlay). Run by browser and by the G2c harness.

  paper/             Public entry: index.ts. Exports paperCommands, holdDecision, bandOf, PaperAuthority port, FitVerdict, PaperHead.
    schema.ts        Design, PaperHead, PaperState, BlockIndex (KEPT projection), ChangeRef, DocJson, StepJson.
    ops.ts           Coach op contracts (zod) and how each is represented as a suggestion.
    commands.ts      paper.steps (stream), paper.replaceText|insertBlock|deleteBlock|moveBlock|setEntryField, paper.keep,
                     paper.setDesign, paper.rename, paper.duplicate, paper.delete.
    authority.ts     PaperAuthority port: THE collab boundary (one lock, two producers of steps). stepsForSuggestion (TODO).
    composition.ts   holdDecision (whole-queue FIFO hold). MAX_HOLD_MS.
    fit.ts           FitVerdict(version, projection), bandOf, paper.checkFit query.
    json.ts          JsonOf helper for op payloads.
    (not sketched)   pm-schema.ts, print route renderer, docx, import.

  coach/             Public entry: index.ts. Exports coachCommands, PLANS, run state machine, admit/usedPercent, RunEvent.
    plans.ts         PLANS table, MODELS. One table feeds quota, billing board, pricing tokens, model choice.
    quota.ts         LedgerEntry (purpose coach|capture|import), PriceBook, costMicros, admit (at run START), usedPercent.
    events.ts        RunEvent with gapless per-run seq (= SSE Last-Event-ID); coalescing constant.
    run.ts           RunState machine (queued, running, awaiting, stopping, finished), transition(), advanceRun() (TODO), ports.
    commands.ts      chat.send, proposal.resolve, run.stop.

  account/           commands.ts: prefs.set, waitlist.join, favorite.toggle. account.export/delete are jobs (not sketched).

  site/              The public site that keeps the old landing. Public entry: index.ts.
    routes.ts        classify(path) (pure), LANDING_PATHS, LEGACY_REDIRECTS, hostRedirect, cachePolicyFor.
    home.ts          decideHome(SessionProbe): what `/` does. hasSessionCookie.
    cta.ts           cta(key): the only way landing code produces a sign-in href.
    seo.ts           headFor, sitemapXml, robotsTxt, assertAllPagesHaveMeta.
    copy.ts          Tokens (stage/plan/price), Claim + Verdict, Figure, launchBlockers, REQUIRED_LEGAL_PATHS.
    mount.ts         mountSite(app, deps): Hono mount order derived from classify().

  server/            Thin shell. Imports registry + contexts' ports. No business rules.
    dispatch.ts      THE pipeline (10 steps, one function), Tx/Db ports, effectsOf (pure), statusOf.
    http.ts          mountApi: three generic routes serve the whole registry.
    (not sketched)   db/, auth (Better Auth), jobs/ (pg-boss), paper/ (authority impl), coach/ (anthropic, fake), capture/.

  web/               Not sketched. useCommand(name) is generic over CommandName; features/ mirror contexts.

  usage/             Compiling call sites: 1-registry, 2-apply, 3-paper, 4-coach, 5-site. They are the spec the types were derived from.
  stubs/             Local .d.ts for better-auth and prosemirror-*.
```

## Import rules (one list)

| Importer                             | May import                                                                                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/*`                             | `core/*`, `zod`                                                                                                                                                                                                                      |
| `apply`, `paper`, `coach`, `account` | `core/*`, own files. **Never another context.** Cross-context needs go through a port in `core` (today: `FactRequest` for the Paper snapshot, a known leak: S-4). Coach uses `apply/stages` only in `site/copy.ts`, which is a leaf. |
| `site/*`                             | `core/*`, `apply/stages`, `coach/plans` (tokens only)                                                                                                                                                                                |
| `registry.ts`                        | every context + `core`                                                                                                                                                                                                               |
| `server/*`                           | `registry`, `core`, contexts' public `index.ts` and ports                                                                                                                                                                            |
| `web/*`                              | `registry` (types), contexts' public `index.ts`, `site/cta`. Never `server/*`.                                                                                                                                                       |

Importable internals: each context's `index.ts` is the only allowed deep-import target; enforce with an oxlint `no-restricted-imports` pattern `src/*/!(index)` for importers outside the context. `core/*` is public by design.

## Where each plan PR lands

| Plan PR                                  | Lands in                                                                                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OC-03 registry, receipts, undo           | `core/{command,undo,receipts,tools,ids,time}.ts`, `registry.ts`, `server/dispatch.ts`, `server/http.ts`. Must include `stream` and `DocEffect` from day one (otherwise OC-10/14 re-open the contract). |
| OC-06/07/09 Apply                        | `apply/*`; `web/features/apply`                                                                                                                                                                        |
| OC-10/11/12/14 Paper                     | `paper/*`, `server/paper/*` (authority impl), `web/features/paper`                                                                                                                                     |
| OC-13/14/15 Coach                        | `coach/*`, `server/coach/*` (loop adapters). **No `tools.ts`**: tools come from `core/tools.ts`.                                                                                                       |
| OC-16 settings                           | `account/commands.ts`                                                                                                                                                                                  |
| landing (no PR exists in the plan; D-02) | `site/*`, `web-site/` build entry, `server/` mount. Proposed PR OC-04b after OC-04 (needs `/login`).                                                                                                   |
