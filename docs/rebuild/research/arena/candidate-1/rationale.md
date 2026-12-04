# Candidate 1: two write doors and one derived tool catalog, on one origin

## Problem

We are rebuilding opencv (Apply board, Paper CV editor, a Coach that edits both) from a blank repo, and first checking that the plan in `docs/rebuild/01-03` holds together. Five things make the shape non-obvious:

- Three actors write the same user data: the person, the Coach (on the server, possibly with the tab closed) and the quiet sweep.
- Apply undo has to be field-level (old #956). Paper undo has to survive later typing.
- Every Coach tool must be a legal strict-mode Anthropic tool.
- Two replicas run both HTTP and the worker.
- The user decided to keep the old landing. Production `opencv.me` still serves `archive/v1` on two hosts, with CTAs pointing to `/sign-in`, while the new app uses `/login`.

Constraints I honored:

- pinned versions as verified today, with `prosemirror-view` 1.44.0 forced through a pnpm override against `@tiptap/pm`'s `^1.42.6`;
- zod 4.6.7, which I verified emits `oneOf` for discriminated unions;
- strict tool schemas, which per the bundled Claude API reference support `anyOf` but not `oneOf`, recursion or optional properties;
- Anthropic tool names must match `^[a-zA-Z0-9_-]{1,64}$`.

## Usage (caller's view)

I wrote these before the types. They live in `src/usage/*.usage.ts` and typecheck against the sketch.

**README: changing user data.**

```ts
// browser: the only row writer, typed from the registry
const res = await commands.send("job.move", { jobId, entry: { to: "closed", reason: null } })
if (res.ok)
  toast.show("Moved to Closed", { label: "Undo", run: () => commands.undo(res.receiptId) })

// a new command is one object; no receipt, undo, SQL or tool code
export const stepToggle = defineCommand({
  name: "step.toggle",
  aggregate: jobAggregate,
  input: z.object({ jobId: JobId, stepId: StepRowId, done: z.boolean() }),
  locate: (i) => [i.jobId],
  coach: { tool: "derive", describe: "Tick or untick a step on a job.", policy: () => "auto" },
  run(slice, input, ctx) {
    /* pure */
  },
})
```

The call sites, by area:

- **Change kernel** (`change.usage.ts`):
  - card-menu close with toast Undo;
  - W5.18 dialog, where the move is sent only on confirm;
  - a Coach tool call through `buildCatalog` and `executeTool`;
  - the quiet sweep as a system actor with a derived CommandId;
  - "Undo changes" on a tailoring run (`undoRun`).

  Four `@ts-expect-error` lines prove the client is really typed. A caller can't send `why: "quiet"`, the stage `"saved"`, a `commandId` inside input, or an unknown command.
- **Apply** (`apply.usage.ts`): `GET /api/board`, which sweeps and then does a pure read; the board query handing a snapshot to `decideSnapshot`; the pulse marking the board stale after a Coach move; rendering columns with `orderColumn` and `stampFor` in the profile zone.
- **Paper** (`paper.usage.ts`): mounting collab behind `createIncomingGate`; the step POST switch over `accepted | behind | gap | refused`; run undo on a closed Paper through `resolveSuggestions({ runId }, "revert")`; the fit meter, which picks the verdict over the hint only when the versions match; Download, which waits for `awaitVerdict`.
- **Coach** (`coach.usage.ts`): the composer switch over `started | queued | capped`; tailing from `lastSeq` with the idempotent `foldRun`; the quota meter.
- **Public site** (`site.usage.ts`): the URL behaviour table plus build and boot. The table:
  - `/` signed out shows the landing;
  - `/` signed in returns a 302 to the start page;
  - `/sign-in` returns a 301 to `/login`;
  - `app.opencv.me/*` returns a 301 to `opencv.me/*`;
  - an unknown path returns a real 404.

## Shape

**Data first.** User state has exactly two write doors, and each owns disjoint tables:

1. **`dispatch(tx, name, envelope, actor)`** writes rows: jobs with their steps and interviews, Paper meta, settings.
   - A command is `defineCommand({ name, aggregate, input, locate, coach, run })`, and `run` is pure over a `Slice<A>` (a map from id to row).
   - The receipt is not declared. It is `diffRow(before, after)` over each aggregate. Keyed child collections are diffed by entity id, so paths look like `steps[st_9x].done`.
   - That makes undo generic (`planUndo`):
     - updated paths are restored only if every one still reads `after`;
     - a created row is retired (soft-deleted) only if it is untouched.

   This replaces 02's hand-declared `touches`, a hand-synced list that misses created rows, and its single-row `apply(job, …)`, which can't express batch `job.add`. _Per encode-lessons-in-structure and single source of truth._
2. **`server/paper/steplog`** writes document bodies. The person's tabs append client steps. The server appends Coach ops and suggestion resolutions, keyed in `paper_ops(run_id, tool_use_id)`. The server applies and validates every step, and only the server may write suggestion marks.

02 rule 1 ("one command path") is false as written: typing never goes through the registry. Naming two doors is honest. It also keeps keystroke-rate traffic off the per-user board lock, because step appends lock the paper row.

**Envelope vs input.** CommandId, actor and `expect` (version preconditions) are envelope fields, never input. So the generated Coach tool schema never asks the model for a CommandId. Envelope ids are deterministic:

- `deriveCommandId({ kind: "coach_tool", runId, toolUseId })` makes a tool retried after a crash a replay;
- `{ kind: "quiet_sweep", jobId, quietSince }` makes two replicas sweeping the same job collide on the receipts unique index;
- ids a command creates come from `idSourceFor(commandId)` (UUIDv5), so the optimistic browser apply and the server apply create the same ids.

_Per make-operations-idempotent._

**Concurrency.** `withUserTx(userId, "user_clock")` locks the row that also holds `board_version`. "One writer per user" and "bump the board clock in the same transaction" are therefore one mechanism, with no per-row `FOR UPDATE` and no deadlock ordering. The idempotency lookup happens inside that transaction. 02 line 138 does it before the transaction opens, which races.

**Coach tools are derived.** The catalog is built from three sources:

- `ALL_COMMANDS` filtered to `coach.tool !== "never"`, renamed `job.move` → `job_move`;
- `PAPER_TOOLS`;
- `READ_TOOLS`.

`strictSchema` rewrites `oneOf` to `anyOf` and refuses at boot any recursion, optional property or open object. The `confirm` policy writes a `coach_proposals` row with the located rows' versions. Approval dispatches the stored input with `actor: coach_approved` and those versions as `expect`, so a stale proposal refuses `out_of_date`.

**Apply.**

- `STAGES` carries `tone`, `quietTracked`, `seed` (step template keys, so seeded steps translate) and `datedBy`.
- `StageEntry` makes illegal states unrepresentable:
  - Not now has no `why` (quiet is derived from the system actor);
  - Applied takes `application: "keep"` on a backward move.
- The snap-back rule is the pure `decideSnapshot`, shared by the G2c harness and the cache. `onAck` adds gap detection (`prev !== acked` triggers a refetch when idle).
- Coach and other-device writes reach the board through `server/pulse`: a `pg_notify` inside the writer's transaction plus a per-replica LISTEN. This replaces BroadcastChannel, which only reaches tabs of one browser, and it is also what the SSE tails of runs and steps need across two replicas.
- The sweep is no longer inside the read. It runs in its own transaction at most once per local day, from board load, from `read_board` and from a daily job. `readBoard` is a pure read.

**Paper.**

- Text blocks and container blocks are disjoint address spaces. `replace_text` takes text ids; `move_block` and `delete_block` take container ids. `set_entry_field` is deleted because `entryTitle` and `entryDate` are text blocks, which would otherwise give two ways to edit an entry.
- Design moves into doc attrs. Template switch and Fit to one page become DocAttrSteps: one Ctrl+Z, synced to other tabs. The verdict key is `(paperId, version)`.
- Suggestions are inline marks (`inclusive: false`) plus a block-level `suggest` attr for inserted, deleted and moved blocks, which marks can't express.
- `expect` is compared against the kept projection.
- There is at most one pending change per text block. A second op from the same run supersedes the first; one from another run refuses. So reverts never nest.
- Keep and Undo always execute on the server, whether the Paper is open or not.
- PDF, DOCX, the verdict and the sent snapshot all use the kept projection. The client hint measures a kept clone, not the live DOM with its struck words.
- The print page is HTML the worker builds itself (`printDocument` and `page.setContent`). No SPA route needs a headless login.
- `FitVerdict` and `FitHint` are separate types.

**Coach.** A run holds a lease, because pg-boss is at-least-once. Each event carries a gapless `seq` (the SSE id) and a `turn` (the model-call index). A resumed attempt writes `turn_reset`, and `foldRun` drops that turn, so a resume shows no duplicates. Other rules:

- A capped send returns `{ kind: "capped" }` and creates no run. This resolves 02's contradiction at lines 294 and 332.
- `mayContinue` bounds a running run by the plan's `maxRunMicros`.
- The quota zone changes only at a week boundary.
- Capture and import calls are ledgered too.
- `sendMessage` starts the run in-process and uses pg-boss only as the recovery net. pg-boss polling alone would eat the 1.5 s first-event budget.

**Public site.**

- One origin, `opencv.me`. `app.opencv.me` and `www` return 301s that keep path and query.
- The kept landing is its own Vite entry under `src/site/`, prerendered, importing nothing from `web/`. Hono serves it before the SPA fallback.
- `/` checks the session server-side with a 150 ms bound and fails open to the landing:
  - signed in: a 302 with `no-store`;
  - signed out: the landing with `s-maxage=300`, and a Cloudflare rule that bypasses the cache when a session cookie is present.
- `/sign-in` returns a 301 to `/login`. `/login` while signed in returns a 302 to the start page. So old CTAs work for both audiences, and kept components import `SIGN_IN_HREF`.
- SEO: one manifest (`PUBLIC_PAGES`) drives prerendered HTML, `sitemap.xml`, `robots.txt`, canonical and og/twitter tags, JSON-LD, and a real 404. App paths send `X-Robots-Tag: noindex`.
- Contradicting copy is handled three ways:
  - the hero board and `/pricing` are derived from `STAGES` and `PLANS`;
  - the logo strip, the stories and the dead pitch/proof figures are deleted;
  - `RETIRED_CLAIMS` fails the build.
- `/terms` and `/privacy` are added, because W1.1 links them.

**Interface depth.** The public surface is small: `commands.send`/`undo`, `dispatch`, `undoRun`, `appendClientSteps`, `resolveSuggestions`, `executeTool`, `sendMessage`/`tailRun` and `mountSite`. Behind it sit idempotency, receipts, undo, locking, cross-replica fan-out, strict-schema generation, proposal guarding, lease and resume, and cache and SEO policy. A new command adds one object and no new surface.

**What it deliberately does not do:** live pagination, manual in-column order, offline write queue, a second layout engine, a sync engine, or an OAuth server.

## Synthesis decision

_Filled in by arena._

## Tradeoffs accepted

- **Two write doors instead of one command path.** We accept that in exchange for typing that never takes the board lock, and an honest boundary that a contributor can see.
- **Receipts derived by diffing whole aggregates.** We accept loading the full job (steps and interviews) for every command in exchange for receipts that can't disagree with the change, and generic undo of creates.
- **`withUserTx` serializes all row writes of one user.** We accept that a person and the Coach writing at once queue for milliseconds in exchange for no deadlocks and one clock.
- **`pg_notify` per write.** We accept one LISTEN connection per replica and payloads under 8 KB (pointers only) in exchange for cross-device freshness. A lost notification only costs latency, because every stream re-reads on reconnect and on a 15 s tick.
- **Design moves into doc attrs.** We accept a migration of what 02 calls `papers.design` in exchange for template and fit changes that undo and sync like edits.
- **Server-side Keep and Undo.** We accept a round trip per click in exchange for one resolution path that also works from `/coach` with the Paper closed.
- **Steps kept 30 days after a snapshot.** We accept a larger `paper_steps` table in exchange for no offline data loss.
- **A hand-written `RETIRED_CLAIMS` list.** We accept it because retired vocabulary can't be derived; the build enforces it.

## Alternatives considered

- **One registry for everything, with Paper edits as commands carrying step payloads.** One door in name only. It exposes collab rebasing to the command kernel, puts keystroke traffic on the per-user lock, and receipts would duplicate the step log. It lost on depth and contention.
- **Declared `touches` with per-command undo hooks (02 as written).** It exposes receipt construction to every command author and breaks on creates, batches and effects. It lost per the hand-synced-list red flag.
- **Two hosts: a landing on the apex (static or Cloudflare Pages) and the app on `app.opencv.me`.** It hides nothing. `/` can't decide signed-in on the server without a `.opencv.me` cookie shared with the static host, which is the 1.6 s client check from archive/v1 again, and SEO and CSP split. Its only merit is zero risk of the CDN caching a redirect, which `no-store` plus a cookie bypass rule already covers.
- **Porting the landing into the SPA (option a).** Soft 200s, no prerender, and every visit loads the app entry. It lost on SEO.

## Open questions and risks

- Does W2.6's "added 10" mean the Coach adds jobs without a proposal? The sketch sets `job.add` to `confirm`, so batch add is one proposal and then one receipt.
- Which stage gets which of the four stage colors? The `tone` values in `STAGES` are guesses.
- Should pending suggestions auto-keep when the panel closes (editor-research section 12.1)? The sketch keeps them pending, per plan default 2.
- Do existing `archive/v1` users and their data migrate? Nothing in the plan says, and production serves them today.
- Who writes Terms and Privacy? Sign-in can't launch without them (old #652, W1.1 footer).
- Is the landing English-only while the app ships Vietnamese (OC-17)?
- Risk: strict mode may also reject `minItems` (the bundled reference lists "complex array constraints" as unsupported). `job.add` uses `.min(1).max(20)`, so G3 must probe every generated schema against the API once.
- Risk: `@handlewithcare/prosemirror-suggest-changes` 0.1.8 has had no release since 2025-11-18. The block-level `suggest` attr is in-house anyway, so G1b should budget for in-house marks too.

## Next implementation step

Build `domain/change` (`diffRow`, `planUndo`) and `server/registry.dispatch` against PGlite, with `job.move`, `job.add` and `paper.duplicate` as the three fixtures. Those cover update, batch create and effect, which are exactly the cases 02's contract can't express.

## Typecheck

```
$ npx tsc --version
Version 7.0.2
$ npx tsc --noEmit -p . ; echo "exit=$?"
exit=0
```

The tsconfig sets `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `noEmit`. The installed packages are zod 4.6.7 and hono 4.13.23. ProseMirror and Better Auth are local stubs in `src/stubs/`. Four `@ts-expect-error` misuse lines in `src/usage/change.usage.ts` compile only because the misuse is rejected.

## Defects found in the plan

Ordered by severity within each group. "01" is `docs/rebuild/01-tech-stack.md`, "02" is `02-architecture.md` and "03" is `03-build-plan.md`. Line numbers are as of 2026-11-29.

### Critical

**C1. "Keep the old landing" has no home in the plan.**

- 01:66 says "Every product screen sits behind login … A marketing page, if one ships, is a separate static build." No PR builds or serves it.
- 02:340-350 has no `/`, no public routes and no `/sign-in`, while every old CTA points to `/sign-in`.
- 03:114 expects "the empty SPA at `/`".
- 03:127 (OC-01 lane 5) enshrines a 200 soft-404 for unknown paths, the very SEO fault `landing-report.md` lists.
- 01:158 and 02:44 say "one origin" without naming it, while production serves two hosts.

Fix: add a PR after OC-01, "Serve the kept landing", with:

- `src/site/` as a prerendered entry;
- `mountSite` route order;
- `/` decided on the server;
- 301s for `/sign-in` and `app.opencv.me`;
- the `PUBLIC_PAGES` manifest feeding sitemap, robots and a real 404;
- the copy guard, and `/terms` and `/privacy`.

Change OC-01 lane 5 to expect a 404 outside app prefixes.

**C2. No production cutover or data plan.**

- `opencv.me` serves `archive/v1` today.
- The plan deploys a new image from a tag (01:168, 03:109) but never says when DNS moves, whether existing users' accounts, CVs and jobs migrate or are dropped, or how Google OAuth redirect URIs change from `app.opencv.me`.

Fix: a cutover section covering a data decision (migrate or notify), a DNS plan, OAuth client updates and a rollback to `archive/v1`.

**C3. No cross-replica fan-out.**

- 01:160 and 02:44 run two replicas, each with HTTP and the worker.
- SSE tails (02:296), Coach steps "reach the open tab over its step stream" (02:268) and Coach moves reaching an open board are written on one process and read on another.
- The only mechanism named is BroadcastChannel (02:187, 03:475), which reaches tabs of one browser only. OC-07 lane 8 and OC-13 lane 5 pass on one replica and fail in production.

Fix: per-user `pg_notify` in the writer's transaction plus LISTEN per replica (`server/pulse.ts`). Delete BroadcastChannel.

**C4. The Coach tool contract fails against the API.**

- (a) Tool names `job.add`, `job.move` and so on (02:321) contain dots. They are illegal under `^[a-zA-Z0-9_-]{1,64}$`. 02:116 even calls the same tool `move_job`.
- (b) zod 4.6.7 emits `oneOf` for `StageEntry` (verified). Strict tool use supports `anyOf`, not `oneOf`.
- (c) `insert_block { node: BlockJSON }` (02:262) is recursive, which strict mode rejects.
- (d) `input` contains `commandId` (02:125), so the generated schema asks the model to invent idempotency keys.

Fix:

- `toolName()` maps `.` to `_`;
- `strictSchema()` rewrites `oneOf` to `anyOf` and fails boot on recursion or optional properties;
- a flat `NewBlock`;
- CommandId moves to the envelope, derived from `(runId, toolUseId)`.

### High

**H1. pg-boss is not exactly-once, and Coach resume is unspecified.**

- 02:44 says "pg-boss makes sure each job runs once." It is at-least-once (expired jobs are retried).
- `RunEvent` (02:304-312) has no seq for `Last-Event-ID`, no model-call boundary and no idempotent tool execution. A resumed run duplicates text, repeats writes and is billed twice without a record.

Fix: a lease on `coach_runs`, a gapless `seq`, `turn` plus `turn_reset`, tool CommandIds derived from `toolUseId`, and ledger rows keyed `(callKey, attempt)`.

**H2. The command contract can't express half the commands.**

- 02:122-130 `apply: (job, input, ctx)` is single-row.
- `touches` (02:127) is declared by hand, a second list that must match `apply`.
- It can't express:
  - batch `job.add` with one receipt (03:972);
  - creates whose ids are unknown up front;
  - `job.move` to Applied, which writes `paper_snapshots`;
  - seeded steps, which are child-row inserts;
  - `paper.duplicate`.
- Undo (02:146) defines only field reverts, so the undo of an add, a step insert or a duplicate is undefined.

Fix: `run(slice) → { next, effects }`, receipts derived by diff, keyed child collections, and undo-of-create meaning retire.

**H3. The PR dependency graph is wrong (03:55-61).**

- OC-06 shows Interview stamps (03:409, 416) and OC-07 seeds Interview and Offer steps (03:483). But `job_steps` and `job_interviews` arrive in OC-09's `0005_job_detail.sql` (03:590).
- OC-06 lane 6 (03:431) "CV deleted", OC-07 lane 3 (03:490) "sent CV snapshot is stored" and OC-09 W5.15 (03:597) all need `papers` and `paper_snapshots` from OC-10, which is not a dependency.
- OC-10's thumbnails need OC-11's template CSS (03:659 vs 712). Its lanes 9-10 (03:682-683) need OC-11's collab client and IndexedDB. Its lane 5 needs job linking from OC-09.
- OC-08's Haiku extraction (03:532) needs the Anthropic client and ledger from OC-13.
- OC-13 lane 1 and its "You see" (03:852, 861) need write tools and fit, but 03:848 says "read tools only". Its read tools need OC-06 and OC-10 tables, while it depends only on OC-05.
- OC-15's "Tailor a copy with Coach" edits via OC-14's paper ops, but OC-14 is not a dependency.
- OC-16's export "every Paper as PDF" (03:1040) needs OC-12.
- G3 (03:48) runs "with the real tools", which are built in OC-14 and OC-15, which depend on OC-13, which depends on G3. That is a cycle.

Fix: move the `job_steps` and `job_interviews` tables into OC-06. Add a minimal Papers table and `paper.create` PR before OC-06. Move the template CSS and collab client into OC-10. Add OC-13 → OC-08, OC-14 → OC-15 and OC-12 → OC-16. Make OC-13's fake scenario read-only. Run G3 with spike tools.

**H4. The plan breaks its own file boundaries, and parallel lanes collide.**

- 03:62 confines Apply PRs to `*/apply/**`, yet OC-07, OC-08 and OC-09 create `src/domain/commands/*.ts` (03:463, 527, 589) and route files.
- OC-14, a Coach PR, edits `paper/**` and `shell/**` (03:898-901). OC-15 edits `features/apply/**` (03:962).
- One shared `schema.ts` and statically numbered migrations `0004`-`0008` (03:398, 590, 650, 836, 1023) are produced by PRs that run in parallel after OC-05 (OC-06, OC-10, OC-13). drizzle-kit's `meta/_journal.json`, its snapshots and TanStack's `routeTree.gen.ts` conflict on every merge, and numbering breaks when OC-10 merges before OC-09.

Fix: put commands inside their module (`domain/apply/commands/`); split the schema per module (`server/db/schema/{apply,paper,coach}.ts`); generate migrations at merge prep after rebase, with no pre-assigned numbers; treat generated files as regenerate-on-rebase.

**H5. Paper suggestions are underspecified where the bugs will be.**

- `move_block`, `delete_block` and `insert_block` (02:263-264) can't be shown as inline insertion and deletion marks.
- `expect` (02:268) isn't defined against pending suggestions (raw or kept text).
- Two runs editing one block give nested reverts, which G1b doesn't test.
- Who executes Keep and Undo (02:272-274) is not said. editor-research section 8.5 says server ops, and the architecture omits it. W2.8's "Undo changes" on `/coach` has no open editor.
- `set_entry_field` duplicates `replace_text` if `entryTitle` has an id (02:265 vs 02:230), and `listItem` and its paragraph both carry ids.
- 02:278 says the fit "shows the kept version", but the client measures the live DOM with struck words, so the hint reads taller than the PDF.
- What projection the PDF and the "CV you sent" snapshot use is unspecified.

Fix: the `BlockSuggestion` attr; `expect` against the kept projection; one pending change per text block; server-side `resolveSuggestions`; disjoint text and container ids; drop `set_entry_field`; the kept projection everywhere, with the client hint measuring a kept clone.

**H6. Paper sync has data-loss and validation holes.**

- `paper_steps` "pruned after a snapshot" (02:92, 03:658), while unconfirmed steps wait in IndexedDB (02:251). A tab offline across a prune can't rebase, and the plan doesn't say what happens.
- "The server appends them" (02:250) never says the server applies or validates steps. A client can post steps that don't apply, or that forge suggestion marks.

Fix: apply each step to `papers.doc` in the append transaction; refuse client suggestion marks; cap batches; keep steps 30 days; an explicit `gap` result that saves a recovery snapshot.

**H7. Design lives outside the step log.**

- `papers.design jsonb` (02:91, 232) is not in ProseMirror history. Yet OC-11 lane 3 (03:739) wants Template "as one undo step" and OC-12 (03:784) wants "Fit to one page … as one undo".
- The verdict `{ fits, overflowPx, pages, version }` (02:284) is keyed by doc version, which a design change doesn't bump.

Fix: design moves into doc attrs (DocAttrStep), so version covers design.

**H8. The IME gate defers a named switch trigger to launch.**

- 01:119 (and editor-research section 11) switches editors if EVKey in Chrome fails. EVKey is matrix row 5.
- G1a gates only rows 1, 4, 7 and 8 (03:39). Rows 2, 3, 5 and 6 are checked in OC-17 (03:1092), after OC-10 to OC-14 are built on the editor.

Fix: put row 5 (and row 2, OpenKey) in G1a, or remove EVKey from the switch condition.

### Medium

**M1. The sweep inside the board read.**

- 02:197 and 03:407 run a writing sweep inside `board.read`, served at `POST /api/reads/*` (03:226), which the boot recipe calls "read-only diagnostics" (03:86).
- Every focus refetch becomes a write transaction.
- Coach-only users are never swept, because `read_board` doesn't sweep.
- Concurrent sweeps on two replicas are unaddressed.
- Where the W5.19 "seen" state is stored is undefined.

Fix: `sweepQuiet` in its own transaction, at most daily, with derived CommandIds; `readBoard` pure; a `seen_at` on sweep receipts.

**M2. The board clock is incomplete.**

- `board_version` bumps only "when an Apply row changed" (02:140), but Paper delete and rename change cards (the "CV deleted" chip, W5.20).
- OC-03 lane 6 (03:249) expects `note.set` (not an Apply row) to bump it by 50.
- The response shape differs between 02:141 (`{ result, receiptId, boardVersion }`) and apply-research section 4.1 (`{ jobs, boardVersion, receiptId }`).
- There is no gap detection when another writer interleaves.

Fix: bump when a linked Paper's meta changes; `BoardAck { version, prev, cards }`.

**M3. The idempotency lookup races.**

- 02:138 looks up `commandId` before opening the transaction (step 2), so two concurrent identical requests both miss.
- A generic "load touched rows FOR UPDATE" (02:139) invites deadlock ordering.

Fix: look up inside the transaction under the per-user lock row, with a unique index as the backstop.

**M4. StageEntry allows wrong states.**

- Not now takes `why: "person" | "quiet"` in input (02:170), so the Coach can claim a system move.
- Applied always requires `appliedOn` and `sentPaperId` (02:172, 03:469), so a backward move from Interview reopens W5.18 and overwrites the application. apply-research shows only on a first application, with `sentPaperId: PaperId | null`.

Fix: `why` derived from the actor; `application: "keep" | {...}`.

**M5. Stage vocabulary claims that don't hold.**

- "Stage colors come from this array" (02:116), but the array has no color field, and there are 4 colors for 6 stages (02:363).
- "A type test fails if any other file writes a stage literal" (02:116, 03:406) isn't implementable as a type test.
- Labels in `domain/` (02:107) conflict with Lingui extraction (02:406).
- Seeded step labels would be stored as English data, which OC-17 can't translate.

Fix: a `tone` field, a lint rule, `Record<Stage, MessageDescriptor>` in `web/i18n`, and step template keys.

**M6. Quota contradictions.**

- 02:294 creates a run on POST, while 02:332 refuses "new runs … with a `capped` event", which can't exist without a run.
- "A run that is already going finishes" (02:332) is unbounded spend; an Opus full rewrite on Pro is the worst case.
- A zone change in W6.1 can start a fresh week early.
- Capture extraction (OC-08) and CV import (G1f) are model calls that are never ledgered.
- The Free weekly budget is never given a number, and 01:146 shows Pro's $2.08 a week against Opus's $1.99, with no margin for hard runs.

Fix: `SendOutcome.capped` with no run, `maxRunMicros`, a quota zone effective at week boundaries, a `purpose` column on the ledger, and G3 setting a number.

**M7. The confirm policy has no mechanism.**

- OC-15 (03:967) says proposals are "guarded by the job's version at proposal time", but OC-03's registry (03:225-229) has no precondition input.
- There is no approve or deny endpoint.
- 02:309 sends the raw `input: unknown` to the browser.

Fix: `CommandEnvelope.expect`, a `coach_proposals` table, `resolveProposal`, and a proposal event that carries only the id and summary.

**M8. The print route needs an authenticated headless browser.**

- `/print/paper/:id` is "server-only" (02:350), but OC-12 builds it as an SPA route (`src/web/routes/print.paper.$id.tsx`, 03:775). Server Chromium would need a session.
- Verdicts run "on a debounced save" (02:284, 03:781) with a pool of 2 per replica and no coalescing.

Fix: the worker renders `printDocument(kept doc)` with `setContent`, and verdicts are pg-boss singletons per paper.

**M9. First-event budget vs pg-boss.**

- "Coach first event after send under 1.5 s" (02:394, 03:877), with runs as pg-boss jobs (03:843). pg-boss picks up work by polling, which in recent majors defaults to a 2 s interval.

Fix: start the run in-process under a lease, with pg-boss as the recovery net.

**M10. Unbuildable or unsafe verification lanes.**

- 03:16 says a human reviews parity diffs and the diff "does not pass or fail a lane by itself". Yet sonnet lanes "pass when the parity diff shows only antialiasing differences on review" (03:181, 302, 426).
- Lanes that need operator hardware or people run inside the agent swarm: OC-11 lanes 8-9 (03:744-745), OC-14 lane 3, and OC-06 lane 10 (VoiceOver, 03:435).
- OC-04 lane 9 (Google OAuth on a preview) can't work, because Google needs a registered redirect URI per preview host and allows no wildcards.
- OC-17 lane 8 (03:1111) deploys production from a PR lane, against 01:168 and 03:12.
- The fixed "ten lanes" produces padding (OC-01 lanes 2 and 7).

Fix: split operator-run lanes from agent lanes; use a mock OIDC provider for previews; move production deploy and rollback to the operator runbook; size lanes to risk.

**M11. Coach "can never delete a Paper" vs run undo.**

- 02:324 forbids it, but undoing a run that duplicated a Paper (`duplicate_paper`, 02:320) must remove the copy.

Fix: state that undo-of-create retires the row and isn't a delete tool.

**M12. Auth rate limit vs Vietnamese networks.**

- 3 sends per 60 s "per address and per IP" (02:154, 03:285). Campus NATs and mobile carrier CGNAT put many students behind one IP, so a class signing up together is blocked.

Fix: a per-address limit, plus a per-IP limit that is far higher or keyed with the browser binding cookie.

### Low

- **L1. Version pins aren't exact.** React "19.2.x" while 19.3.1 is current (01:23). TanStack Router "1.x, exact pin" with no number (01:24); it is 1.170.46. `prosemirror-collab` "exact pin" (01:35) is 1.3.1. zod "4.x" (01:49) is 4.6.7, against rule 3 (01:11). "`prosemirror-view` 1.44.0 or later" (01:100) contradicts exact pins and omits the needed `pnpm.overrides` against `@tiptap/pm`'s `^1.42.6`.
- **L2. The suggest-changes fallback is underestimated.** `@handlewithcare/prosemirror-suggest-changes` 0.1.8 has had no release for a year (last 2025-11-18). The "about a day" in-house fallback (01:115) ignores block-level suggestions.
- **L3. `hc` gives no types here.** "The `hc` client shares route types" (01:82), but there are none for the generic `POST /api/commands/:name`. The typed client must come from the registry (`web/lib/commands.ts`).
- **L4. Account deletion misses third-party copies.** It hard-deletes rows and R2 objects (02:383) but not Langfuse traces or PostHog replays, which hold CV text.
- **L5. Notification settings do nothing.** W6.1's notification toggles ship in OC-16 (03:1028), but no PR sends a reminder, although 01:88 lists reminder emails as jobs.
- **L6. The 30-day soft-delete purge has no owner.** No PR has a purge job (03:1213). Purging a Paper must not cascade into a job's "CV you sent" snapshot.
- **L7. W1.7 has no failure path.** "Setting up your space" must finish "or shows the app anyway" (02:157), but defaults aren't created idempotently on first read, so a timed-out W1.7 leaves a user with no board clock row.
- **L8. Job numbers have no allocator.** The per-user `number` (`/apply/:jobNumber`) has none under concurrent person and Coach adds, and optimistic adds can't know it. The sketch makes it server-assigned and `"pending"` on the client.
- **L9. Refusal codes are incomplete.** 02:375 lists `out_of_date`, `duplicate`, `capped` and `forbidden`, but undo needs `changed_since`, replay needs `idempotency_mismatch`, and forged ids need `not_found`.
