# Candidate 3: five deep modules, no global registry

## Problem

Rebuild opencv (Apply board, Paper editor, Coach that edits both, plus the kept public landing) and
check that the written plan holds together. The plan's spine is one command registry: every change
to user data is a `defineCommand`, with one receipt table, one undo, and Coach tools generated from the
contracts (`02-architecture.md:9`, `:118-148`). That works for Apply and does not fit the other
three things the product does: Paper's edits are ProseMirror steps in an ordered log
(`02-architecture.md:247-253`), the Coach's Paper edits are suggestion marks (`:255-278`), and the
public site is not user data at all. This candidate asks what the system looks like if each
bounded context owns its writers, its persistence, its undo and its Coach tools, and HTTP and the
Coach are thin adapters over five facades.

Constraints honored: pinned stack (Hono 4.13.23, zod 4.6.7, TS 7.0.2 here), one origin, one image,
`domain/` import rule generalised to "no deep imports between contexts", the user's decision to keep the
old landing, and the verified facts (React 19.3.1, `prosemirror-view` 1.44.0 needing a pnpm override,
suggest-changes 0.1.8 last released 2025-11-18, production still serving `archive/v1` on two hosts).

## Usage (caller's view)

Written first; the compiled versions are `src/usage/*.ts` and the types in `src/*` were derived from them.

**Apply.** The caller opens a board for an actor and calls methods. Receipt, version bump, idempotency and
sweep live behind them.

```ts
const snap = await apply.open(ctx).open()                       // page load: read + sweep, one transaction
const r = await apply.open(ctx).move(key, { jobId, entry })     // key = Idempotency-Key header
if (r.ok) toast({ undo: r.receiptId, version: r.boardVersion })
await apply.open(ctx).undo(receiptId)                            // per-field refusal, not per-job

const board = apply.open(coachCtx)                               // narrower TYPE for the Coach
await board.move(commandIdFor(runId, toolUseId), { ... })
board.delete(...)                                                // does not compile: Coach can never delete
```

**Paper.** The tab talks to the step log; the Coach talks to ops; neither sees the other's rows.

```ts
const doc = await paper.open(ctx, id) // null if not yours
const r = await doc.steps.append({ clientId, seq, baseVersion, steps }) // ok | behind(missing) | reset
await doc.suggestions.revert({ by: "run", runId }) // run card "Undo changes"
await doc.suggestions.keep({ by: "change", changeId }) // person only
const results = await (await paper.open(coachCtx, id))!.apply(
  key,
  ops,
)(
  // one batch, one version
  await paper.open(coachCtx, id),
)!.suggestions // does not compile: no such member
```

**Coach.** One send, one SSE tail, one "Undo changes" that fans out.

```ts
const r = await coach.open(ctx).send(key, { chatId, text }) // { runId } | refusal capped | busy
for await (const e of coach.open(ctx).events(runId, lastEventId)) write(`id: ${e.seq}\n...`)
const reports = await coach.open(ctx).undoRun(runId) // [{apply: 2 undone, 1 skipped}, {paper: 3 undone}]
```

**Site.** `/` is the only cookie-dependent public path.

```ts
const visitor = await account.visitor(headers)
const d = site.entry(visitor?.settings ?? null, query) // redirect(start page) | landing
site.legacy("/sign-in?next=/apply") // { to: "/login?next=/apply", status: 301 }
signInHref(parseNext("/settings/billing") ?? undefined) // the one place "/login" is spelled
```

## Shape

### Contexts and ownership

Five modules (`module-map.md`): `account`, `apply`, `paper`, `coach`, `site`, over a behaviour-free
`kernel/` (brands, clock, `Ctx<Actor>`, ports, `Refusal`, `CoachSurface`). Each context owns its tables, its
migrations folder, its idempotency table and its undo. `compose.ts` is the only file that names all of them.
HTTP (`http/app.ts`) is parse, one facade call, map result.

### (a) Declare, dispatch, receipt, undo, Coach tools

There is no `defineCommand`. An operation is a **method on a facade**. What the plan's registry did
generically moves inside the context that owns the data:

- **Declare.** Apply declares payload schema and Coach policy once per operation in `applyContracts`
  (`apply/contracts.ts`). The facade interface `ApplyWriters` must have exactly those keys:
  `SameKeys<ApplyWriters, ApplyContracts>` is `true` or the build fails. The HTTP mount iterates
  `Object.keys(applyContracts)`; the tool builder is typed `Record<CoachKeys<ApplyContracts>, ...>`, so a
  new contract with no tool runner does not compile and a `coach: "never"` contract produces no tool.
- **Dispatch.** The facade method opens the transaction, replays on `(userId, commandId)` against Apply's own
  store (`Replay<T>` from kernel), runs pure reducers (`reduceMove`, shared with the browser), writes rows,
  bumps `board_version`, writes the receipt, returns `Receipted<T, R>` carrying `receiptId`, `boardVersion`, `replayed`.
- **Idempotency key.** `commandId` is a parameter, not part of the payload. A person's comes from the
  `Idempotency-Key` header; the Coach's is `commandIdFor(runId, toolUseId)`; the sweep's is
  `sweepCommandId(jobId, jobVersion)`. All three are derivable, so a worker that crashes after commit and
  replays the tool call writes nothing twice.
- **Receipt and undo.** Apply's receipt is a list of `FieldChange {jobId, path, before, after}` (a receipt can span jobs,
  fixing the single `job_id` in `apply-research.md:5.2`). `planUndo` is pure: write `before` iff every touched
  field still equals `after`. Paper does not use receipts (below). The two never share a format.
- **Coach tools.** Each context exports a `CoachSurface { tools(), changesOf(), undoRun() }`. The Coach never
  imports `apply/` or `paper/`; `compose.ts` passes `[apply.surface, paper.surface]`. `ToolDef.guard` captures a
  version at proposal time; `run` refuses if it moved. Narrowing is in types: `Ctx<ActorOf<"coach">>` selects
  `CoachBoard` (no `delete`) and `CoachPaper` (no `keep`, no raw `steps.append`).

### (b) Apply

- `STAGES` is the only stage declaration. `ENTRY` is `satisfies { [K in StageId]: ZodType<{to:K}> }`, so a stage
  without an entry schema is a compile error, and `StageEntry` is derived, never written.
- Order is derived (`orderColumn`: earliest dated thing, then `lastActivityAt`, then number). No stored position.
- Time: `LocalDate` and `Instant` are brands; `kernel/time.ts` is the only conversion. `Clock` rides in `Ctx`.
- **Sweep.** `board.open()` reads, plans (`planSweep`, pure), writes each move as the System actor in the same
  transaction, and returns the post-sweep snapshot plus unseen notices. `board.peek()` is a pure read and is what
  focus refetch and the Coach's `read_board` call. This keeps "load sweeps" from the plan but removes writes from
  every other read (see defect D11). Eligibility reads current state and the command id derives from the job
  version, so two replicas sweeping at once write once.
- **Snap-back.** `acceptSnapshot(local, snap)` in `apply/shared.ts`: apply iff `snap.boardVersion >= ackedVersion` and
  nothing is pending. One comparison, shared by the browser and the property test.
- **Paper link.** `PaperPort` (kernel) is what Apply needs: `freezeSent`, `lookup` (drives "CV deleted", never stored),
  `duplicate`. Paper implements it; Apply never imports Paper. Ports take the `Ctx` and join `ctx.tx`, so freezing the CV
  and moving the job are one transaction while both live in one Postgres.

### (c) Paper

- **Ids.** `BlockId` is assigned by one plugin on create/split/paste and by the server for Coach inserts. `ChangeId` is
  derived: `changeIdFor(commandId, opIndex)`. The suggest-changes plugin must be called with `preventJoin`, or two
  adjacent changes merge ids and per-change Undo reverts too much (D7).
- **CoachOp** is a zod discriminated union in `paper/shared.ts` (tab and server read the same schema). `expect` is compared
  with `sameText` (NFC, NBSP-folded) against the **kept projection**, the same text `read_paper` showed. Results are
  `ok{changeId, replayed} | out_of_date{current} | no_such_block | schema | composing_hold`.
- **Step log boundary** (`paper/steplog.ts`). Five invariants: single writer path via `(paper_id, version)` PK; batches are atomic;
  `(clientId, seq)` replays are no-ops; the server never rewrites a step (it refuses non-NFC with `not_nfc`, D8); a client behind
  the pruned snapshot gets `reset`. Coach edits are built server-side and appended through the same `StepLog.append`.
- **Suggestion marks are Paper's undo.** `revert` and `keep` take a `SuggestionSelector` (`change | run | all`) and are idempotent
  (a replay changes nothing). Because Keep strips marks, the run card could not know its own status afterwards, so Paper keeps
  a small `coach_changes(run_id, change_id, status)` ledger; `changesOf` reads it (D7).
- **Fit.** `FitVerdict` always describes the `"kept"` view and carries `version`; `FitState` is `fresh | stale` so a verdict for
  an old version is labeled, not trusted. `checkFit(timeoutMs)` returns whatever state exists at the deadline.
- **Composition hold.** `holdReducer` (pure, in `shared.ts`) holds _all_ incoming steps while composing or within
  `BACKSPACE_WINDOW_MS` of a Backspace, then releases them in order as one batch. It cannot be per block: collab steps are
  ordered (D20). The caller feeds ticks; no timers inside.

### (d) Coach

- **Events** carry `seq` (the SSE id), and `proposal`/`resolved` and `question` give `waiting` runs a way out.
- **Lifecycle** is `transition(state, signal)`: `queued -> running -> waiting|done|failed|cancelled|capped`. Terminal states absorb
  every signal, so a replayed `finish` after a restart is a no-op. `waiting` ends the pg-boss job; `answer`/`decide` enqueue the
  continuation, so no worker sleeps on a person. One non-terminal run per user.
- **Ledger.** One row per model call, unique on `(run, callSeq)`; `quotaOf(rows, budget, now, zone)` is pure and shared, so the
  tab's "38% used" and the server's admission are the same function. `RUN_CEILING` bounds an admitted run. Apply's capture
  extraction reports through `SpendPort` (D18).

### (e) Public site

- **One origin.** `opencv.me` serves landing and app; `app.opencv.me` becomes a 301 to the same path (`site.canonicalHost`).
  Reasons: first-party cookies and no CORS (the plan's rule, `01-tech-stack.md:Hosting`), one session lookup at `/`, and the old
  two-host split existed because the old SPA needed a host check to tell landing from app. Two hosts would be right only if the
  landing were deployed independently (CDN-only); the user chose to keep it, not to host it separately.
- **Build.** Option (b) of `landing-report.md`: a second Vite entry plus a prerender script writes one HTML file per route and
  `manifest.json`. Hono serves them before anything else. `<Link>` becomes `<a>`, figures are client-only islands, and inline styles
  move to classes so the landing does not need a loose CSP (otherwise `style-src-attr` is scoped to site routes only).
- **Routing order** (`http/app.ts`): host redirect, `/health`, `/api`, `/` decision, `sitemap.xml`, `robots.txt`, app prefixes (SPA
  shell), then legacy redirect, prerendered page, or a real 404. The SPA fallback is **only** for `APP_PREFIXES`; unknown paths
  are true 404s (the old site returned 200 for everything). `PathOverlap` is a type-level proof that no landing path starts with an app
  or server prefix.
- **`/`.** Signed-in: 302 to the start page. Signed-out: landing. `Cache-Control: private, no-cache` on `/` (same URL, cookie-dependent),
  `public, s-maxage=3600, stale-while-revalidate` on every other landing page. A cookie-free request skips the database.
- **CTAs.** The landing writes no URL: CTA blocks are `"sign-in" | "waitlist"` and render through `signInHref`. Old links (`/sign-in`,
  `/sign-up`, in external pages and blog posts) get a 301 to `/login` with the query kept. `?next=` passes `parseNext`, which accepts
  only same-origin app paths, so sign-in is not an open redirect.
- **SEO.** `planSeo` is one input and four outputs: head tags (canonical, og, twitter, JSON-LD `Organization`/`WebSite`/`Article`/`FAQPage`),
  `sitemap.xml`, `robots.txt` (Disallow `/api/`, `/print/`, `/dev/`, app prefixes), headers (`X-Robots-Tag: noindex` on the shell and 404).
- **Contradicting copy.** Copy is data (`PageSpec`). Stage names are `{t:"stage", id}` blocks rendered from `STAGES`; prices and limits are
  `derived:plans` from `PLANS`; testimonials, outcome stats and the logo strip are `needs-evidence` and are withheld, not shown, until a source exists.
  `auditPages` fails the prerender on legacy vocabulary (`Inbox`, `Pitch`, `Proof`, `Saved`, daily caps), plan mismatch, retired figures and
  broken links. The old hero board figure shows four stages: it is rebuilt on `STAGES` and fixtures, or marked `retired`. Terms and Privacy are
  new pages (the old site has none, `landing-report.md:25`).

### Interface depth

`apply.open(ctx)` hides: transaction, replay, the field receipt format, version bump, sweep, CV freeze, and per-actor narrowing. The
caller learns eleven method names and `Receipted`. `paper.open(ctx,id)` hides the collab log, snapshot pruning, mark rewriting, NFC verification and the
fit queue; the caller learns `steps`, `suggestions`, `fit`. `CoachSurface` is four members. `http/app.ts` has no rule in it.

Principles applied: boundary-discipline (zod at HTTP and tool edges, branded types inside), encode-lessons-in-structure
(`SameKeys`, `satisfies`, `CoachKeys`, narrowed facades, `PathOverlap`), make-operations-idempotent (derived ids everywhere an automatic actor writes),
separate-before-serializing-shared-state (receipts and marks never merge; the "recent changes" feed merges at read), single-source-of-truth
(`STAGES`, `PLANS`, `SITE_PATHS`).

### Proof it typechecks

```
$ npm i -D typescript@7.0.2 && npm i zod@4.6.7 hono@4.13.23
$ npx tsc -v
Version 7.0.2
$ npx tsc --noEmit -p .                     # strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes
$ echo $?
0
$ npx tsc --noEmit -p tsconfig.web.json     # kernel/ + src/*/shared.ts + web-usage.ts only
$ echo $?
0
$ node scripts/check-web-closure.mjs
web closure ok (15 files)
```

No diagnostics. Three `@ts-expect-error` lines in `src/usage/` assert the narrowing (Coach cannot `delete` a job, cannot `keep` a suggestion);
the compiler would report an _unused_ directive if either call became legal. The closure script was verified to fail when `apply/shared.ts`
imports `board.ts` (it lists `receipts.ts` and `board.ts`).

## Synthesis decision

(Filled in by arena.)

## Tradeoffs accepted

- We accept **no single "all changes" table** in exchange for undo that matches each data shape. Consequences: the person's "recent changes" feed and the
  activity log (W5.4 reads receipts) merge from two stores at read time, and `Z` is Apply-only (Paper keeps Ctrl+Z), so the plan's "one `Z` for the last
  receipt" (`02-architecture.md:148`) is narrower here.
- We accept **a run-level undo that is a fan-out, not a transaction**: `undoRun` returns one `UndoReport` per context; "Undid 3 of 4" is a legitimate result.
- We accept **a contract table per context** (Apply has one; Paper's five tools are hand-written). That is the old registry's idea at one-context scale,
  without the global `touches`/`apply(job,...)` shape that Paper cannot satisfy. Adding a second table-driven context means a second copy of the tool builder.
- We accept **same-database transaction composition** through `ctx.tx` (freeze CV + move job atomically). Splitting Paper into its own service would turn it into a saga.
- We accept **`board.open()` writes on a read** (the plan's choice), contained to one named method and a `POST`, instead of removing the sweep from reads altogether.
- We accept **the Site importing `apply/shared` and `account/plans`** so the landing cannot retype a stage or a price. It couples the landing build to the product's tables on purpose.
- We accept **one run per user at a time**. "You can keep typing" queues the next message; a send during `waiting` cancels the waiting run.

## Alternatives considered

1. **The plan's global registry** (`defineCommand`, one receipt table, `touches`, generic dispatch). Wins on uniformity: one HTTP route, one undo, one idempotency
   table, one tool generator. Loses on depth for Paper and the site: Paper's writers are step batches and mark ops that do not fit `apply(job, input)`, so the plan
   already exempts them (`02-architecture.md:276`) and then claims "every change" (`:9`). The registry's surface (`touches`, `apply`, receipts) leaks into every command file;
   here that complexity sits inside the context that needs it.
2. **Event log of intents** (every actor appends an intent, projections derive state and undo). Strongest cross-context undo and audit. Rejected: it makes the Paper step
   log a second log, needs projections for the board's 300 ms read, and is the "durable task framework" the plan explicitly defers (`02-architecture.md:13`).
3. **Landing as public routes inside the SPA** (`landing-report.md` option a). Least work, keeps every SEO fault of the old site and delays first paint behind a session
   call; rejected. **Two hosts** (landing on its own origin): rejected because it brings back CORS-free-by-luck cookies, two deploys and two CSPs for no gain, since the landing
   has no API.

## Where this shape strains

1. **Idempotency across contexts.** Each context owns its replay store, so there is no global "this command id produced these effects". Coach tool calls are safe because the id
   is derived and every facade dedupes on it, but a _single_ tool call that touches two contexts (`tailorCopy`: duplicate Paper, then link) is two keyed steps (`${key}:dup`, `${key}:link`).
   A crash between them leaves a valid orphan copy that the replay re-uses. That is a saga, not a transaction.
2. **One "Undo changes" for a mixed run.** The run card needs `apply.undoRun` and `paper.undoRun` and cannot make them atomic. Partial results are inevitable
   (a job edited by hand since is refused while the Paper revert succeeds). The UI must render a report, and the Coach's `artifact` event must count both contexts.
3. **The Coach still sees a list.** `CoachSurface[]` in `compose.ts` is a registry of two. It is the smallest honest one: it is typed, it is the only list, and tools, run undo and
   `changesOf` all derive from it.
4. **Per-context contract tables duplicate the tool builder.** Apply is table-driven, Paper is not. If Paper grows table-shaped operations (rename, template), the pressure to lift
   `contract()` into a generic builder returns, and that builder is a registry.
5. **Cross-context reads.** Board cards need CV titles (`PaperPort.lookup` per board read); search across Papers and jobs (a future `Search`) has no owner.
6. **Idempotency table count.** Three (Apply, Paper, Coach) instead of one; the `IdempotencyStore<T>` interface keeps them uniform, but purge and monitoring are three jobs.

## Open questions and risks

- Is `Z` meant to be global (last receipt of any kind)? If yes, a thin `Activity` read-model merging receipts and `coach_changes` is needed; this candidate does not build it.
- Should `board.open()` be the only sweeping call, or should the sweep also run from a daily pg-boss job so a user who never opens the board still gets banner notices by email later?
- Does the person's Keep on a mixed run also freeze anything in Apply? (Today: no. Keep is Paper-only.)
- Will `@handlewithcare/prosemirror-suggest-changes` accept caller-supplied ids and `preventJoin` for every op, and can it express block deletion and move? G1b does not test this (D7).
- What is the per-run cost ceiling in dollars? `RUN_CEILING.costMicros` is a placeholder; it needs G3 data.
- Do we want the landing's English-only copy indexed before Vietnamese exists? `hreflang` is deferred; the sitemap lists English only.

## Next implementation step

Land `kernel/` plus `apply/stages.ts`, `shared.ts` and `receipts.ts` with their pure tests (`planUndo`, `acceptSnapshot`, `orderColumn`, `planSweep`), and the `tsconfig.web.json` closure check in CI, before any table exists.

---

# Defects found in the plan

Each row: where, what is wrong, concrete fix. Line numbers are the files as read on 2026-11-29 at about 21:50 (`01-tech-stack.md` was edited during this run; its version pins
now read React 19.3.1, router 1.170.46, zod 4.6.7, collab 1.3.1 and the `pnpm.overrides` note, so the version defects found earlier are **not** counted). Severity: S1 blocks a correct
build, S2 breaks a PR or a gate, S3 weakens a guarantee.

| #   | Sev | Where                                                                                                                                                                        | Defect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Fix                                                                                                                                                                                                                                                                                              |
| --- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | S1  | `01-tech-stack.md:66` ("A marketing page, if one ships, is a separate static build"); `02-architecture.md:340-352` (route table); `03-build-plan.md:96,57-61`, whole PR list | The user decided to keep the old landing, and no doc has it. No route for `/pricing /about /help /stories /blog /terms /privacy`, no rule for what `/` does, no PR, no SEO, no CTA mapping (`/sign-in` vs `/login`), no handling of contradicting copy, no redirect for `app.opencv.me`. `OC-01` makes `/` the SPA (`:96`, lane 5 at `:127` asserts SPA fallback returns 200 for any unknown path, which is the old soft-404 bug). Terms and Privacy do not exist either (`landing-report.md:25`) and W1 boards link them.                                                                                                                                                                                                                                                      | Add PR OC-04b "Public site" after OC-04: prerender build, Hono order from `src/http/app.ts` here, `/` decision, `/sign-in` 301, `app.` host 301, `sitemap/robots`, `auditPages` gate, Terms and Privacy pages. Change lane 5 to "unknown public path returns 404". Rewrite `01:66`.              |
| D2  | S1  | `02-architecture.md:9` vs `:249-253`, `:272-278`; `03-build-plan.md:651,653`                                                                                                 | Rule 1 says every change to user data goes through one command registry. Paper's typing, steps, snapshots, Coach edits, Keep and Undo do not (step endpoint `GET                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | POST /api/paper/:id/steps`, `03:651`), while `paper-create/rename/duplicate/delete` are registry commands (`03:653`). Two write paths for one entity, and the registry's `apply(job, input, ctx)` shape (`02:128`) cannot express a step batch.                                                  | State the true rule: "Apply and Paper-library changes use commands; Paper content uses the step log; Coach Paper edits use `CoachOp` through the step log." Or adopt per-context facades as here. Remove "every change" from `:9`.          |
| D3  | S1  | `02-architecture.md:148`, `:276`; `03-build-plan.md:968` (OC-15)                                                                                                             | "Undo changes" is promised as one function (`:148`) but Paper undoes with marks (`:276`) and OC-15 builds only "undoes every receipt of the run in reverse order". A run that edits a Paper and moves a job (the plan's own flagship: tailor + link) has no defined single undo, no partial-result rule, no ordering between the two.                                                                                                                                                                                                                                                                                                                                                                                                                                           | Define `undoRun` as a fan-out returning a per-context report (see `CoachSurface.undoRun`); specify partial success; add a fixture to OC-15 that mixes both.                                                                                                                                      |
| D4  | S1  | `03-build-plan.md:62` vs `:218,463,526,589,653,1022`, `:220`, `:901,960`                                                                                                     | The file-boundary rule says Apply PRs touch only `src/domain/apply/**`, `src/server/apply/**`, `src/web/features/apply/**`, but their commands live in `src/domain/commands/**` (shared folder, five PRs). `src/server/db/schema.ts` is one file edited by OC-03, 06, 09, 10, 13, 16 (merge conflicts by design). `src/server/coach/tools.ts` is edited by OC-14 and OC-15, which the graph allows in parallel (`:60`). OC-14 also edits `src/web/shell/coach-panel.tsx` and `composer.tsx` (Coach and shell files in a Paper PR). `02:318` says tools are generated from contracts, `03:960` says hand-register them.                                                                                                                                                          | Per-context folders for schema, commands and tools (`src/<ctx>/...`), schema split per context, migration folder per context. Delete the hand-registration step or delete "generated". Serialise OC-14 and OC-15 or give each its own tool file.                                                 |
| D5  | S1  | `03-build-plan.md:469` vs `:463,588,650`; `:58`, `:407`                                                                                                                      | Sequencing: OC-07's `job.move` to Applied requires `sentPaperId` and freezes a Paper snapshot, but `papers`/`paper_snapshots` arrive in OC-10 (`:650`), after OC-07 and OC-09. OC-09's `cv-menu` lists Papers and `job.linkCv` (`:588`) but depends only on OC-07 (`:58`). OC-06's sweep is "a normal `job.move` by System" (`02:197`) but `job.move` ships in OC-07 (`:463`). `apply-research.md:3.2` says `sentPaperId: PaperId                                                                                                                                                                                                                                                                                                                                               | null`; `02:172`and`03:469` say required.                                                                                                                                                                                                                                                         | Move the Paper table and `PaperPort` into OC-05b (before OC-06) or make `sentPaperId` nullable and wire the freeze in OC-10; add OC-10 to OC-09's dependencies; ship `job.move` in OC-06 with the sweep; make the type nullable everywhere. |
| D6  | S2  | `03-build-plan.md:60` vs `:905`, `:848`, `:1040`                                                                                                                             | OC-14 `check_fit` reads the server verdict (`:905`) built in OC-12, but OC-14 depends on OC-11 and OC-13 only. OC-13 "registers read tools" for board and Paper but depends only on OC-05 (no tables yet). OC-16 depends only on OC-13 but its export test asserts every Paper as PDF and the board as CSV (needs OC-12, OC-06). **G1f** (`:44`) gates no PR.                                                                                                                                                                                                                                                                                                                                                                                                                   | OC-14 after OC-12; OC-13 registers tools through `CoachSurface` so it can land first with none; OC-16 after OC-12 and OC-06; add G1f to OC-14.                                                                                                                                                   |
| D7  | S1  | `03-build-plan.md:40` (G1b), `02-architecture.md:259-276`, `editor-research.md:159-161`; `01-tech-stack.md:115` (suggestion marks paragraph)                                 | Suggestion plan is weaker than it reads. (1) G1b tests only `replace_text` and `insert_block`; `delete_block`, `move_block`, `set_entry_field` have no defined suggestion form (the library's marks are inline plus `blockBoundarySuggestion`). (2) The library joins adjacent suggestions unless `preventJoin` is passed, so "one `changeId` per tool call" and per-change Undo break. (3) `Keep` strips the marks, so the run card cannot say "kept" or count changes afterwards; no ledger exists. (4) 0.1.8 was last released 2025-11-18 (12 months); the fallback "about a day of work" understates in-house marks with rebase, block boundaries and revert. (5) `revert_change`/`apply_change` ops in `editor-research.md:8.5` are missing from `CoachOp` (`02:259-266`). | Extend G1b to all five ops plus Keep/Revert and adjacent-change joins; define `delete_block` = deletion marks on all text and `move_block` = deletion plus insertion under one `changeId`; pass `preventJoin` and derived ids; add a `coach_changes` ledger; budget one week for in-house marks. |
| D8  | S1  | `02-architecture.md:230`, `:244`; `editor-research.md:6` rule 3                                                                                                              | "NFC at every boundary including save" cannot hold with a step log: rewriting text inside a step changes lengths and desyncs every client's unconfirmed steps and rebasing. Unikey/OpenKey output can be decomposed and the live DOM is never normalised (`:230`), so stored text can be NFD. `expect` compares (`:268`) then fail on a visually identical string.                                                                                                                                                                                                                                                                                                                                                                                                              | Server verifies, never rewrites: refuse non-NFC batches (`not_nfc`) and have the tab normalise idle blocks as ordinary steps; normalise on derive (search, PDF, DOCX, `read_paper`, `expect` via `sameText`).                                                                                    |
| D9  | S1  | `02-architecture.md:99,138`; `:197`, `:295-297`; `01-tech-stack.md:160` "Make Coach runs resumable"                                                                          | Idempotency has no key for automatic actors. `receipts.command_id` is unique per user and "minted by the client"; the System sweep and the Coach have no client. A worker restart replays a tool call and writes twice; two replicas sweeping the same state race on a missing key. `apply-research.md:5.2` has one `job_id` per receipt but batch `job.add` is "one receipt" (`03:972`).                                                                                                                                                                                                                                                                                                                                                                                       | Derived keys: `commandIdFor(runId, toolUseId)`, `sweepCommandId(jobId, version)`; receipt carries `changes[]` with per-change `jobId`.                                                                                                                                                           |
| D10 | S2  | `02-architecture.md:295-312`, `:332`                                                                                                                                         | Coach run lifecycle has holes. `question` and `proposal` events imply a run waits for a person, but the run is one pg-boss job with no `waiting` state, no continuation, no `proposal` resolution event (approve, deny, stale). Events have no `seq` though `Last-Event-ID` replay needs one. `text` deltas persisted per token multiply rows. No per-run step or cost ceiling and "a run already going finishes" (`:332`) lets a looping model spend without bound; nothing limits concurrent runs per user so two replicas admit twice at 99%.                                                                                                                                                                                                                                | `RunState.waiting`, `RunEnvelope.seq`, `resolved` event, coalesced text rows, `RUN_CEILING`, one non-terminal run per user (partial unique index).                                                                                                                                               |
| D11 | S2  | `02-architecture.md:197`; `03-build-plan.md:407`; `02:393`                                                                                                                   | `board.read` writes (sweep inside a read, on `/api/reads/*`). Every focus refetch can write, bumps `boardVersion` while the client has commands pending (fighting the snap-back rule), and the Coach's `read_board` would sweep as the wrong actor. The 300 ms read budget (`:393`) now includes a write transaction.                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Split `open()` (page load, sweeps) from `peek()` (pure). Budget `peek` at 300 ms and `open` separately.                                                                                                                                                                                          |
| D12 | S2  | `03-build-plan.md:220` vs `:277`; `:105`, `:126`                                                                                                                             | OC-03's migration `0001_registry.sql` creates `receipts` and `board_version` per user before the `user` table exists (auth is OC-04, `0002_auth.sql`), so no foreign key. Migration numbers are fixed in text (`0004`, `0005`, `0006`) while OC-10 runs parallel to OC-06 to 09 (`:59`): collisions and a shared drizzle journal. The advisory lock on boot (`:105`) is a session lock; behind Neon's pooled (transaction-mode) endpoint it does not hold, so lane 4's pass is environment-dependent.                                                                                                                                                                                                                                                                           | Order: auth tables first; per-context migration folders; use `pg_advisory_xact_lock` or the direct (unpooled) URL for migrations; run lane 4 against the pooled URL.                                                                                                                             |
| D13 | S2  | `02-architecture.md:396` vs `03-build-plan.md:376`, `:1120` (OC-17 perf rule)                                                                                                | The 250 KB `/apply` JS budget is measured in OC-05, when `/apply` is an empty state, and never again; OC-17 only guards +15 KB growth. `/apply` ships the board, Pragmatic DnD, TanStack, Base UI and Lingui. The 1.6 GB image limit (`:139`) is set before the Playwright base image's size is known.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Re-measure the absolute budget in OC-06, 07, 09 and as a launch gate in OC-17; record the base image size in OC-01.                                                                                                                                                                              |
| D14 | S2  | `03-build-plan.md:48` vs `:60`, `:831`                                                                                                                                       | G3 gates OC-13 and says "with the real tools", but the tools (`check_fit`, Paper ops, `job.add`) exist only in OC-12, 14 and 15. The gate cannot pass with product tools; with spike tools its cost and pass-rate numbers will not hold.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Split: G3a (cost per call, Haiku/Sonnet/Opus floor, before OC-13) and G3b (the 20-case eval with real tools, a gate on OC-15 and on launch).                                                                                                                                                     |
| D15 | S2  | `03-build-plan.md:1083,1090` vs `:848` (OC-13)                                                                                                                               | Rate limits on Coach sends and capture, Sentry and Langfuse land in OC-17, but OC-13 spends real money from the first preview. `02:375` promises errors "with the run id or command id" long before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Per-user send limit and run ceiling in OC-13; Sentry in OC-01; keep PII scrub tests in OC-17.                                                                                                                                                                                                    |
| D16 | S2  | `03-build-plan.md:1213` item 5; `02-architecture.md:383`                                                                                                                     | "Soft delete for 30 days" has no purge job in any PR, and account deletion (`02-architecture.md:383`, `03-build-plan.md:1040`) must also hard-delete soft-deleted rows. `canonical_key` unique index `WHERE deleted_at IS NULL` (`apply-research.md:3.2`) is not in the OC-06 file list.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Add a purge job to OC-09 (jobs) and OC-10 (Papers); account delete test includes soft-deleted rows.                                                                                                                                                                                              |
| D17 | S3  | `03-build-plan.md:651`                                                                                                                                                       | OC-10 `thumbnail.ts` renders "page 1 of the read-only page with template CSS" but template CSS is OC-11 (`:712`, `templates/*.css`) and the Chromium route is OC-12.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Defer thumbnails to OC-12 or ship static placeholders in OC-10.                                                                                                                                                                                                                                  |
| D18 | S2  | `02-architecture.md:206` vs `:331`                                                                                                                                           | Capture runs a Haiku extraction (`:206`) but quota counts "each model call" only for the Coach (`:331`); OC-08 has no ledger write, so capture is unmetered and unbounded per user.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `SpendPort` from Apply into the ledger; count capture against the weekly budget or give it its own cap.                                                                                                                                                                                          |
| D19 | S3  | `02-architecture.md:282-284` vs `editor-research.md:8.1`                                                                                                                     | `FitVerdict` differs between docs (`measuredBy`, `view` absent). The print route `/print/paper/:id?version=n` does not say whether it renders the kept projection or the raw doc with deletion text, so the verdict can disagree with what Download exports. `/print/...` is listed as a route (`:350`) loaded by Chromium without a session.                                                                                                                                                                                                                                                                                                                                                                                                                                   | One type with `view: "kept"` and `version`; print route takes a signed short-lived token, never a cookie, and is noindex.                                                                                                                                                                        |
| D20 | S3  | `02-architecture.md:242` vs `:270`                                                                                                                                           | The Vietnamese rules say never write the block being typed; the sync section holds all incoming steps. Per-block holding would reorder ordered collab steps, so only the global hold is implementable, and it delays Coach steps for the whole composition.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | State "global hold, bounded by `BACKSPACE_WINDOW_MS`"; add a ceiling (for example 2 s) after which steps are applied at a safe point.                                                                                                                                                            |
| D21 | S3  | `03-build-plan.md:1214` item 4 vs OC-06 stamps (`:409`); `apply-research.md:3.1`                                                                                             | "Closes in at 7 days or less" and "Quiet for at 7 or more" overlap at day 7 for a Maybe? job with a deadline; precedence is unspecified. `apply-research.md:3.1` adds "Moves to Not now in n days from day 21", missing from OC-06. Quiet days definition (`lastActivityAt`, not bumped by sweep) appears only in research.                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `stampOf` precedence: closes_in wins; add the from-day-21 line to OC-06; move the definition into `02`.                                                                                                                                                                                          |
| D22 | S3  | `design-spec.md:§6 q13`; `02-architecture.md:100`, `03-build-plan.md` OC-05                                                                                                  | The third favorite kind (`Checkout UX study`, medal) has no entity; `favorites` is "entity kind and id" with two kinds.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Decide: drop the third kind in OC-05 or name the entity.                                                                                                                                                                                                                                         |
| D23 | S3  | `apply-research.md:5.1` vs design W2.6; `02:126`                                                                                                                             | `job.add` policy: research says "confirm for single add; batch is one receipt" but W2.6 shows the Coach adding 10 without a prompt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Pick: always `confirm` (this candidate) with a batch proposal card, or `auto` for batch with one undo.                                                                                                                                                                                           |
| D24 | S3  | `03-build-plan.md:1092`, `:1022`, `:1028` (OC-16 `prefs-set`, time zone)                                                                                                     | Rows 2, 3, 5, 6 of the IME matrix (hardware) are checked in OC-17, after the editor, Coach stream and Vietnamese catalog are built on top of OC-11; a failure there forces a rework the gate structure was meant to prevent. `prefs-set` changes `time_zone` mid-week and the quota window moves with no rule.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Run rows 2, 3, 5, 6 as part of G1a or OC-11's gate; specify that quota uses the zone at read time.                                                                                                                                                                                               |

## Top 10 by severity

D1 (no landing anywhere), D2 (rule 1 false for Paper), D3 (no mixed-run undo), D4 (file boundaries contradict file lists), D5 (Paper needed before it exists in Apply),
D7 (suggestion marks under-specified and under-tested), D8 (NFC at save vs step log), D9 (no idempotency key for Coach and sweep), D10 (run lifecycle holes), D6 (OC-14, 13, 16 dependencies and the orphan G1f gate).
