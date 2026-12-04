# Legacy opencv (tag archive/v1) research report

Scope: read-only research for the rebuild plan. Nothing here recommends copying code. All paths are at `archive/v1` (read with `git -C /Users/quanvu/OpenCV show archive/v1:<path>`). Head commit `7d440f55`. Evidence labels: **measured** (counted from the tree or log), **read** (seen in a file), **inferred** (my reading).

Goal restated: the user wiped `main` on purpose and wants a fresh design for the AI career coach (Paper editor, Apply tracker, Coach chat) for Vietnamese students and new grads. This report says what the old build learned, what it cost, and what it depended on.

## 0. Shape of the project

- **Measured.** 1,093 commits, 2026-08-21 to 2026-11-28 (about 14 weeks). 84 in Aug, 61 in Sep, 250 in Oct, 698 in Nov. Authors "Quan Vu" 794 and "Rick Vu" 290. Almost all work was agent-driven (AGENTS.md, ADR 0001).
- **Measured.** Commit subject types: fix 337, feat 206, chore 205, refactor 185, docs 23. About 31 percent of all commits are `fix`. In Nov, 234 of 698 commits start with fix or hotfix.
- **Product name drift.** Started as "OpenPath" (`openpath-app.vercel.app` in early docs), became "opencv" (`opencv.me`, `app.opencv.me`, `api.opencv.me`). The word set drifted too (see section 3, stage ids).
- **Product reality (read).** `AGENTS.md`: product chrome is English. A stored `language: "en"|"vi"` exists in `packages/domain/src/account/account.ts` but "does not mean translation exists". Pitch, Proof flow, job discovery and paid upgrades are placeholders. There is no analytics (issue #57 asks if the funnel should be measured; open, labeled ready-for-human).

## 1. Stack and versions actually used

All from package.json files at archive/v1.

**Monorepo and tooling**

- pnpm 10.33.4 workspace (`pnpm-workspace.yaml`: `apps/*`, `packages/*`), Turborepo `^2.11.9` (`turbo.json`), Node `>=22.16` (Railway builds set Node 24), TypeScript `~6`, Prettier 3.9 + tailwind plugin, oxlint `^1.95` (`oxlint.config.ts`, `lint:design`) plus ESLint 10 / typescript-eslint 8 per package, `ts-packwerk 0.1.3` (`packwerk.yml`: layers app, shell, feature, kernel, platform), `outtrue`, `fontkit`, Playwright-core 1.65 for UI checks.
- Tests: vitest 5 (api, web, ui, paper-engine), node:test (domain, guards, scripts), fast-check 4.10 (property tests), testing-library + jsdom 27 + fake-indexeddb (web), PGlite 0.5 (devDependency of api only, `DB_DRIVER=pglite` for local dev and harness clones), TLA+ (tla2tools 1.7.4 pinned by sha in `.github/workflows/ci.yml`, Java 21).

**Web** (`apps/web/package.json`)

- React 19.3, Vite 8.1, TanStack Router `^1.170` and TanStack Query `^5.104`, Tailwind 4 (`@tailwindcss/vite`), Better Auth client, sonner, lucide-react, zod 4, `use-effect-reducer`, `prosemirror-model` (pure, for the engine types).
- UI kit `packages/ui`: shadcn 4 + `@base-ui/react` + class-variance-authority + `@dnd-kit/core|sortable` (Apply board), `@fontsource-variable/inter`, tw-animate-css.
- `packages/stageshow`: vendored faux-product-UI illustration kit for the landing page (`vendor.mjs`, `NOTICE.md`).
- Deployed as static SPA behind Caddy (`apps/web/Dockerfile`, `Caddyfile`, generated `host-routing.caddy`) with a marketing host (`opencv.me`) and an app host (`app.opencv.me`).

**API** (`apps/api/package.json`)

- Hono `^4.13` on `@hono/node-server` 2.1, Drizzle ORM 0.45 + drizzle-kit 0.31 + `pg` 8.23, zod 4, Better Auth `^1.7.7` with `emailOTP`, `genericOAuth` (Google), `@better-auth/oauth-provider` and `@better-auth/cimd` (it is also an OAuth server for outside agents).
- AI: `@anthropic-ai/sdk` 1.6.0 directly (no Vercel AI SDK). Model constant `COACH_MODEL = "claude-opus-5-5"` for every plan and mode (`packages/domain/src/coach/coach.ts`).
- MCP server: `@modelcontextprotocol/server` 2.4.0 + `@modelcontextprotocol/hono` (outside agents drive the same commands).
- Documents: `pdfkit` 0.21 (PDF out), `mammoth` 1.13 and `@xmldom/xmldom` (Word in), `unpdf` 1.9 (PDF text in), own `.docx` writer (`apps/api/src/paper/word/write-docx.ts`).

**Paper engine** (`packages/paper-engine/package.json`)

- Headless ProseMirror only: `prosemirror-model|state|transform|history|collab`, `linebreak` 1.1.0. No `prosemirror-view`, no Tiptap, no BlockNote, no Yjs (all removed at the end, ADR 0009).

**Fonts** (`packages/paper-fonts/fonts.json`, `apps/web/public/fonts/*`)

- Liberation Sans, Serif, Mono and Carlito (sha256 pinned), with a generated metrics table per face (`packages/paper-fonts/metrics/*.json`). Caladea was dropped because it lacks 37 Vietnamese code points (ADR 0009). Landing uses Inter variable. A freshness test (`scripts/paper-font-metrics-fresh.test.mjs`) checks metrics against font files.

**Deploy and infra** (`.railway/railway.ts`, `apps/web/Dockerfile`, `docs/adr/0003`)

- Railway only (earlier: Vercel for web, Aug to Oct; `vercel.json` and `railway.json` appear in history). Two services, `api` (Nixpacks, `preDeployCommand: pnpm --filter api run migrate`, `/health` check, restart ON_FAILURE x10) and `web` (Dockerfile + Caddy). Managed Postgres with app tables in schema `opencv_app`. Infra as code via the `railway` npm package (`railway/iac`). Merge to `main` is a production deploy; Railway waits for approval that names only a green commit (ADR 0003). No staging.

**CI** (`.github/workflows/ci.yml`, `nightly.yml`, `.github/rulesets/main.json`)

- Jobs: guards (matrix), static (prettier, lint, typecheck, build via turbo `--affected`), test-api (3 shards), formal-postgres (postgres:18 service), test-web (3 shards), formal-tla (gated on touched models), aggregate `ci`. Nightly "Full run on main" opens an issue on failure. Ruleset: linear history, required check `ci`, 0 required reviews. `CODEOWNERS`, issue templates, labels file.

**Env vars** (`.env.example`)

- Web: `VITE_API_URL`, `VITE_PUBLIC_ORIGIN`, `VITE_APP_ORIGIN`.
- API: `PORT`, `WEB_ORIGINS` (supports one `*` per entry), `DATABASE_URL`, `SESSION_SECRET` (32+), `AUTH_URL`, `RESEND_API_KEY`, `AUTH_EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ANTHROPIC_API_KEY`, `COACH_DAILY_TURN_LIMIT_{FREE,PRO_FREE,LIGHT,MAX}` (20, 0, 10, 5), `COACH_SESSION_HOURS` (4), `COACH_RUNTIME=fake`, `COACH_DURABLE`, `GMAIL_ENABLED`, `INBOX_FIXTURE`, `MAIL_PROVIDER=fake`, seed vars `SEED_EMAIL|PASSWORD|NAME`, `DB_DRIVER=pglite`.

**External services depended on**: Anthropic API; Resend (sign-in code email); Google OAuth (sign-in) and Gmail read-only scope (`apps/api/src/inbox/store.ts`, off by default); Railway (compute, Postgres, IaC); GitHub (CI, rulesets, issues as the delivery system); Vercel (early web hosting, later dropped). Earlier history: OpenRouter then Vercel AI SDK then Anthropic SDK (section 2b). No payment provider exists anywhere (grep for Stripe, PayOS, MoMo, VNPay returned only landing marks).

## 2. How the hard parts were solved

### 2a. Paper: document model, editor, pagination, export, Vietnamese

- **Final design** (ADR `docs/adr/0009-paper-engine-on-prosemirror-steps.md`, `docs/product/paper/engine.md`, code `packages/paper-engine/src`): a pure engine with eleven functions (`createEngine(ports)`), flat schema `doc > block+` (title, subtitle, heading, subheading, paragraph with list/level/align/spacing/keep-with-next/one right tab stop, photo, table, divider, page break). Stored JSON is the ProseMirror JSON. One `DocCommand` union serves keyboard, toolbar, paste, Coach and outside agents. Coach commands carry `expect` (exact text replaced); a mismatch is a refusal, never a guess.
- **Own layout in integer millipoints** from generated font metrics plus bundled line-break data, so browser, server, thumbnail and PDF break identically (`packages/paper-engine/src/layout`). A hidden textarea receives keys, composition and clipboard; the page is painted from layout, never editable browser text.
- **Sync**: server-ordered change log, one integer version per Paper, one writer per Paper, `prosemirror-collab` rebase, pending changes in IndexedDB until acknowledged, a recovery panel for text whose place cannot be proved (`apps/api/src/paper/log`, `apps/web/src/lib/paper-pending-store.ts`, `paper-sync.ts`, TLA+ `apps/api/src/paper/PaperLog.tla`).
- **Undo**: `Step.invert` for own groups; Coach/agent changes undone through a receipt Undo that maps through later changes or refuses with "The Paper changed there since" (`packages/paper-engine/src/revert.ts`).
- **PDF out**: server PDFKit with subset CID fonts and ToUnicode maps, three extractors checked to read Vietnamese text in order (`apps/api/src/paper/pdf/write-pdf.ts`). Ctrl+P opens the server PDF, never browser print.
- **Word**: in via mammoth + xml parsing (`apps/api/src/paper/word/read-docx.ts`), out via own writer (`write-docx.ts`); import converts to a Paper and keeps the original beside it (ADR 0008). Round-trip tests in `word/round-trip.test.ts`. Hostile-fixture import tests in `apps/api/src/paper/import/`.
- **Vietnamese**: five prototypes ran before engine code (Vietnamese input, font drift, keystroke time, PDF text extraction, spelling), passing on Chromium, Firefox, WebKit on Linux. Not testable on Linux and left to real devices: macOS Telex, Windows Unikey/EVKey, iOS/Android keyboards, VoiceOver/NVDA. The Vietnamese spelling dictionary is GPL, so spelling was deferred (ADR 0009). `insertCompositionText` without a live composition is treated as plain insert (Firefox quirk).
- **"Fits one page"**: I found no feature that fits a CV to one page. Pagination is A4 pages of boxes; a keep-with-next rule and page-break blocks exist. The grep for "fit one page" only hit landing copy and one browser test. Treat it as unsolved, not as a solved capability.
- **How well**: the engine passed prototypes and 79 engine test cases plus model tests (`two-tabs.model.test.ts`, `no-text-loss.model.test.ts`, `exact-undo.model.test.ts`, `selection.model.test.ts`), but it landed 2026-11-27 and removal of the old core finished 2026-11-28 (PRs #2311 to #2327). Its own ADR lists known gaps: no columns, no text wrap, no headers/footers, our own caret/selection/IME/accessibility/spelling are ours to maintain, and a named fallback to `prosemirror-view` if real-device input fails. It was **not proven in production for any length of time**. Open issues #1802 (a character typed during a Coach write can be lost; found by a random test), #1836, #1607, #1518 remained.
- **`packages/paper-corpus`**: CV and clipboard fixtures plus `corpus.test.mjs` (48 files, 147 LOC). The corpus is real test data for import and round-trip; that part worked as intended.

### 2b. Coach: one registry, tool calling, streaming, undo, quotas, fake runtime

- **One registry** (ADR 0007, `packages/domain/src/operation.ts`, `apps/api/src/registry/registry.ts`, `bind.ts`). Each product action is an _operation pair_: a contract in `packages/domain/src/operations/<ctx>/<verb>/operation.ts` (`defineOperation`: name, `kind: read|command`, zod `input`/`publicResult`, `coach: auto|confirm|never`, `destructive`, `idempotency: keyed|none`, `writes`/`dependsOn` resource refs, delegate marker for outside agents) and a server binding `apps/api/src/<ctx>/operations/<verb>/server.ts` with its reversal. A generator (`scripts/catalog.mjs`, output `packages/domain/src/generated/catalog.ts` and `apps/api/src/generated/catalog.ts`) builds the catalog and gates `build` and `typecheck`. **79 operations (49 commands, 30 reads).** The web calls two generic endpoints, `POST /api/commands/:name` and `POST /api/reads/:name`; the Coach tool list and the MCP tool list are built from the same registry. The kernel knows actors (Person, Coach, Delegate, Visitor), never a context.
- **Approval and undo**: `coach: confirm` makes a command a _Proposal_ in `pending_actions`; the person's Approval executes it as the Coach actor; every executed command writes an `activity` row (receipt) with a reversal plan and an expectation (`expect`) so Undo refuses if later state changed (`registry/expectation.ts`, `undo-guards`, TLA+ `UndoLater.tla`). Idempotency keys in an `idempotency` table.
- **Streaming**: Hono SSE (`apps/api/src/coach/sse.ts`, `http.ts`, route `POST /:id/turns`, `GET /:id/events`), heartbeat, abort handling, typed stream parts in `packages/domain/src/coach`. Model calls use `client.beta.messages.toolRunner` with `thinking: adaptive`, `output_config.effort: medium`, eager input streaming, `cache_control` ephemeral on the stable prompt, `max_iterations` 8, 4096 output tokens per step (`apps/api/src/coach/anthropic-runtime.ts`, `task-budget.ts`).
- **Durable tasks**: Coach work that continues after the person leaves (`coach_tasks`, `task_events`, `task_checkpoints`, `tool_intents`; `task-store.ts`, `worker.ts`, `embedded-worker.ts`; TLA+ `CoachTask.tla`, `CoachTurn.tla` with ~16 configs and mutant configs). Heavy machinery for a single-process Node API.
- **Quotas**: daily turn caps per plan/mode through env (`COACH_DAILY_TURN_LIMIT_*`), usage rows in `coach_usage` (`usage-store.ts`, `coach-usage-schema.ts`), plan `free|pro` and Coach mode Free/Light/Max in `packages/domain/src/account/account.ts`. Free and Pro-free caps are 20 and 0; Light 10; Max 5. All modes use the same model; modes differ by cap only (**inferred** from `DEFAULT_COACH_MODELS`).
- **Fake runtime**: `COACH_RUNTIME=fake` scripted runtime `apps/api/src/coach/fake.ts` (265 LOC) plus `anthropic-fixture.ts`; used for UI and scenario tests, never on production (rule in `.env.example`). This worked well and let all Coach flows be tested with zero provider calls.
- **Safety**: fixed system prompt forbids inventing qualifications; attached content is "untrusted data, never instructions" (`coach/prompt.ts`); `basedOn` revision required for edits; SSRF-hardened posting fetch (`apps/api/src/job/fetch-posting.ts`: blocked hosts, private IP checks, 8 s timeout, 512 KB cap, 4 redirects).
- **Provider history (git -S on package.json)**: OpenRouter runtime (2026-08-26, `QVE-140`) plus `openrouter/free` for free tier (`QVE-180`), then Vercel AI SDK, then "Coach runs on Claude through Anthropic's own toolkit" (2026-11-06, `0887875d`). UI toolkit: assistant-ui ExternalStoreRuntime (Aug 27) then AI Elements (Oct 24, DS-2). Three runtime generations in 10 weeks.

### 2c. Auth and sessions

- Better Auth with `emailOTP` (6 digits, 300 s, hashed storage, 3 attempts, 3 sends per 60 s), Google via `genericOAuth` only when both env values exist, `emailAndPassword` disabled (`apps/api/src/auth.ts`). Email delivery via Resend; without keys the API logs the code (dev). Cookie sessions; HTTPS makes cookies `SameSite=None; Secure` for cross-host web and API (`cookieAttributesForAuthUrl`). Origins checked by `trustedOrigins` against `WEB_ORIGINS`.
- Started as email+password (Aug 25), switched to email code on 2026-10-27 (`5711003a`).
- Pain: code-guess burning (#1411, open: a stranger can burn a victim's three guesses), per-address send limit added late (#1401), terms/privacy links unreachable at sign-in (#652). Extra scripts `scripts/verify-auth-production.mjs`, TLA+ `AuthOtp.tla`.
- The API doubles as an OAuth 2 provider (`oauthProvider`, `cimd`, dynamic client registration, MCP resource `/mcp`) with tables `oauth_*`, `agent_connections`, `agent_tool_calls` (context "Agents"). Open issues #1424 (consent screen hides where approval is sent) and #1425 (approval vs client cleanup race).

### 2d. Apply board

- Stages: `saved | applied | interview | offer | closed` (`packages/domain/src/apply/job.ts`). One writer for stage: `job.move` ("the only stage writer", `coach: confirm`). Any stage to any stage; no transition table was found.
- Order within a column: base-62 fractional position string (`packages/domain/src/apply/job-position.ts`, property test `job-position.property.test.ts`), set by `endOfStage`. dnd-kit in the web kit.
- Extras: checklist table, notes, priority (with a version check on approval, TLA+ `PriorityGrant.tla`), starring, calendar read, link/unlink Papers, job preview, posting fetch + interpretation, duplicate URL refusal (`DUPLICATE_JOB_MESSAGE`).
- Drift pain: ADR vocabulary said saved/applied/interview/offer/closed while code used `inbox | prep | sent | live | closed` for months (issue #437, open). Apply web feature is 5.7k LOC; `ApplyPersist.tla` models its persistence.

### 2e. Billing, plans, waitlist

- Billing is a placeholder: `billing.get` returns plan plus price copy (`packages/domain/src/operations/billing/get/operation.ts`, `billingSchema`). Plan `free|pro`, message "Light and Max need Pro" (`PLAN_REQUIRED_MESSAGE`). No payment provider, no webhooks.
- Waitlist: `notify.request` command with topics `jobs | proof | pitch` (`notify_requests` table). That is the whole waitlist.

### 2f. Guards, AGENTS.md, packwerk, glossary, docs

- `AGENTS.md` (104 touches over history, the most-edited file): product language, architecture rules, issue-first worktree workflow via `scripts/ocv-tools.mjs`, "no comments in any file" (baseline `scripts/no-comments.baseline.json`), "every bug gets two fixes: root cause and a new guard", light mode only, no em dashes or middle dots in code or copy.
- `packwerk.yml` + `pack.yml` per folder (checked by `ts-packwerk check`) define layers app > shell > feature > kernel > platform and enforce public entry points.
- `GLOSSARY-MAP.md` + `docs/product/<ctx>/GLOSSARY.md` for seven contexts (Account, Control, Paper, Apply, Inbox, Coach, Agents) plus planned Space, with "Avoid" words and an "Overloaded words" section. Guard tests keep retired words out (`scripts/retired-words.test.mjs` per issue #437/#433).
- `packages/guards`: only 510 LOC (`run-tests.mjs`, `run-group.mjs`, `wall-clock.mjs`); the actual guards live in `scripts/` as 218 listed checks (`node scripts/list-checks.mjs`), 169 retirement records in `scripts/retired`, a guard ledger of 196 files in `scripts/guard-ledger` with flip proofs (`scripts/guard-ledger.mjs`, `guard-ledger.proofs.json`).
- ADRs (`docs/adr/0001..0009`): CI is the review; kinds own defect classes; merge is production deploy; Yjs merge (superseded); rebuild behind a spec; contexts are the modules; control imports no context; one Paper document; ProseMirror engine.
- Spec by scenarios: `apps/api/src/scenarios/*.scenario.test.ts` (18 files) drive operations from outside (ADR 0005).

## 3. Pain: churn, rewrites, deprecated parts

**Measured from `git log --name-only`**

- Most-touched product files: `apps/api/src/paper/store.ts` (56), `apps/web/src/features/paper/paper-library.tsx` (56), `apps/api/src/app.ts` (55), `apps/api/src/paper/commands.ts` (52), `packages/domain/src/index.ts` (59), generated `packages/domain/src/generated/catalog.ts` (57), `apps/web/src/features/coach/coach-tool-labels.ts` (48), `apps/api/src/db/schema.ts` (38), `apps/api/drizzle/meta/_journal.json` (38).
- Process files outrank product files: `AGENTS.md` 104, `docs/packs.md` 64 (generated doc committed), `scripts/ocv-tools/*` 1,025 touches, `scripts/guard-ledger/*` 479, `.claude/skills` 718.
- In Nov, scripts touches (3,155) were about 23 percent of all file touches vs 10,346 in apps and packages. Scripts total 69.5k LOC, near the size of the API.

**Rewritten more than twice**

1. **Paper document and editor: five generations in about 12 weeks.** (a) structured CV field editor with jsonb content and v1/v2 codecs (Aug 25 to Oct); (b) block editor on BlockNote + Yjs log (Nov 2 to 4; `45c14332`, `8a898484`); (c) "Word pages" where the imported .docx is source of truth (Nov 8 to 12, ADR 0008 first form); (d) rich Tiptap + Yjs (`packages/paper-crdt`, Nov 15 to 17, ADR 0004); (e) ProseMirror engine with server log (Nov 27 to 28, ADR 0009). ADR 0005 states it: "four generations of the Paper document, two ways to declare an operation... fourteen cleanup programs each added a new generation and left the old one standing". 167 of the commits that mention Paper are in November. Cause: editor-quality requirements (IME, undo, paste, Word fidelity, same page everywhere) were learned only after shipping each; the Yjs ADR itself says semantic rebase was disabled because a second text representation flattened structure, and ADR 0009's person audit found Ctrl+A plus a key wiped a Paper, 200 ms per keystroke on a three-page CV, and dropped rich paste.
2. **API shape: registry rebuilt.** "rebuild the api on one registry" (`63944da8`, 2026-10-27), then op pairs (Nov 25 to 26), then ADR 0006/0007 refactors of control. ADR 0005 counts two ways to declare an operation and a kernel importing the products it serves.
3. **Coach runtime: three providers/SDKs and two UIs** (OpenRouter, Vercel AI SDK, Anthropic SDK; assistant-ui, AI Elements); "remove the deprecated single-model Coach path" (Oct 23); "Remove old Coach path once the saved path has run safely" (#1129, open); durable task machinery added in Nov.
4. **Delivery process rebuilt repeatedly.** Merge queue added then removed 2026-11-24 (ADR 0003: 13 of the delivery tool's 34 fixes were queue-wait code; 12 of 200 queue runs failed after a green PR run); agent reviewers added then dropped 2026-11-13 (ADR 0001: 26 of 43 reviewer verdicts found a blocking defect after the builder said done, and one passing verdict let an imported-CV outage reach production). Staging then no staging.
5. **UI vs design file.** Design source `opencv.pen`, `opencv-kit` CLI, parity frames, "screens show controls their design frame does not have" (#948, #951, #954, #498). Design token and kit follow-up issues (#335 to #337). Fixed costs spent on pixel parity guards rather than users.

**Self-measured dysfunction (open issues)**

- #1303: 51 of 118 commits on main start with fix (43 percent; target under 25). #1304: 45 percent of 244 the week before.
- #1310: 57 percent of fixes repaired code last touched the same week (89 percent the week before).
- #1305: owner caught 39 percent of fixes. #1306: PR #1096 merged with 74 source files against a 25-file rule.
- #1307/#1308/#1309: PR checks failed 20 percent of weekly runs; merge queue failed 4 percent; five queue failures came after a green PR check.
- Hotfixes that took production down: `fbeae9ae` web build not in the gate (Oct 27), `f62966fd` and `68d0090e` API production build (Oct 28), `f21556a8` undo refused on a real database (Nov 3), `19a7e52d` "production cannot start: the server loads the Paper engine as source" (Nov 28, `#2297`). Cause pattern: tests passed on source or PGlite while the built artifact or real Postgres failed.
- #1511 "Full run failed on main" (13 comments): a recurring red nightly. #1802: random-seed property tests make main red on unrelated changes.
- Open work still inside the product: #1166 CI test balance, #1432 saves moving PR head, #1749 tests that assert styling words, #1461/#1462 writing-page save bugs, #1450 deep link waits for whole document list, #288 TypeScript 7 upgrade, #287 PGlite upgrade (harness clone times out), #292 Vite upgrade.

**Deprecated or legacy markers**

- `docs/adr/0004` superseded by 0009; `0008` amended by 0009. Dropped tables: `paper_doc_updates`, `paper_package_{heads,versions,candidates,trash}` (migration `0029_paper_drop_old`). Migrations `0009_reset_paper_rows`, `0028_paper_engine_reset` reset Paper data because "stored data is test data". `scripts/retired/` holds 169 retirement records for removed checks. `.claude/` was deleted (PR #1096, 285 files) then skills moved to `.agents/skills`. `packages/paper-crdt` deleted in `0ced81aa`.

## 4. Scale facts (measured, tracked files at archive/v1)

| Area                  | Files | LOC (ts/tsx/mjs/js/css/sql) | Test files | Test cases (it/test lines) |
| --------------------- | ----- | --------------------------- | ---------- | -------------------------- |
| apps/web              | 842   | 110,645                     | 260        | 1,448                      |
| apps/api              | 630   | 67,609                      | 168        | 821                        |
| scripts               | 1,031 | 69,516                      | 220        | 1,390                      |
| packages/domain       | 194   | 12,584                      | 30         | 108                        |
| packages/ui           | 94    | 11,352                      | 22         | 176                        |
| packages/paper-engine | 55    | 7,438                       | 15         | 79                         |
| packages/stageshow    | 51    | 6,595                       | 1          | n/a                        |
| packages/guards       | 10    | 510                         | 5          | 15                         |
| packages/paper-corpus | 48    | 147                         | 1          | n/a                        |
| packages/paper-fonts  | 16    | 0 (JSON data)               | 0          | n/a                        |

- Total tracked files 3,038. Product code (apps and packages) about 216k LOC; scripts about 70k LOC more.
- **Roughly 4,000 test cases**, 29 property/model/formal test files named in the tree, 16 `*.formal.test.ts`, 11 TLA+ specs (`apps/api/src/**/*.tla`, plus `apps/web/src/features/apply/ApplyPersist.tla`) each with mutant configs.
- **Web features by LOC (non-test)**: paper 14.4k, landing 10.7k, coach 6.3k, apply 5.7k, app-shell 2.1k, inbox 2.0k, settings 1.9k, auth 1.7k.
- **HTTP surface**: 79 operations (49 commands, 30 reads) behind two generic RPC endpoints; about 24 additional explicit routes (Better Auth mount, `/health`, `/health/deep`, `/api/public-config`, `/api/session`, Coach turn and event SSE, file upload `/files`, `/photo`, `/import`, `/letter-attachment`, `/files/:id/bytes`, `/connect`, `/callback`, MCP and OAuth discovery under `/.well-known`).
- **DB**: 40 tables created, 5 dropped, about 35 live in schema `opencv_app` (app: account, activity, chats, chat_messages, coach_tasks, task_events, task_checkpoints, tool_intents, coach_usage, connections, agent_connections, agent_tool_calls, files, photo_refs, idempotency, inbox_messages, inbox_threads, job_checklist, jobs, notify_requests, paper_docs, paper_changes, paper_shares, pending_actions, auth_limit_counters; Better Auth: user, session, verification, plus 7 `oauth_*`). 30 SQL migrations (`apps/api/drizzle/0000` to `0029`).
- **Contexts**: 7 product contexts plus 1 checking context in the glossary.

## 5. Lessons for the rebuild (evidence in brackets)

1. **Settle the Paper document model before building anything on it, and prototype the hard input cases first.** The Paper was rebuilt five times in 12 weeks; the last engine only worked because five prototypes (Vietnamese input, font drift, keystroke time, PDF text, spelling) ran before engine code. [ADR 0005, ADR 0009 "What the prototypes found"; `git log` Paper commits Nov 2 to Nov 28]
2. **Use an existing ProseMirror-class editor core for editing, not a hand-rolled input layer, unless real-device Vietnamese IME is proven.** The no-`prosemirror-view` hidden-textarea design has an explicit untested risk on macOS Telex, Unikey/EVKey and mobile keyboards, with a named fallback to `prosemirror-view`. [ADR 0009 "Not testable on Linux", "Named way out"]
3. **Pick one document model and one export path; treat Word as import/export only.** Keeping imported .docx as source of truth cost a full generation and left 33 operations serving four document kinds. [ADR 0008; `packages/domain/src/operations/paper/*`; drizzle `0022_job_word_pages`, `0026_paper_rich_only`]
4. **Same-page-everywhere needs shared font metrics and Vietnamese-complete fonts from day one.** Liberation and Carlito pinned by sha with generated metrics; Caladea rejected for 37 missing Vietnamese code points. [`packages/paper-fonts/fonts.json`, ADR 0009 fonts]
5. **Server PDF from the same layout, text-extractable, is the right choice for ATS-bound CVs.** PDFKit with subset CID fonts and ToUnicode maps was verified against three extractors on Vietnamese text. [`apps/api/src/paper/pdf/write-pdf.ts`, ADR 0009 PDF]
6. **Do not treat "fits one page" as solved by the old code; design it explicitly.** No feature fits content to a page; only A4 pagination, keep-with-next and page-break blocks exist. [grep at archive/v1; `docs/product/paper/engine.md` shapes]
7. **A single typed command registry that every actor (UI, Coach, outside agents) runs is the best idea in the old build; keep the idea but not 79 operations' ceremony.** Each op needs a contract file, a binding file, a generated catalog and a coverage test. [`packages/domain/src/operation.ts`, `scripts/catalog.mjs`, 79 `operation.ts` plus 79 `server.ts`, ADR 0007]
8. **Build receipts and Undo into every Coach-writable command from the first one, with an `expect` basis.** Retrofitting caused many "Undo of X must not erase later change" issues. [`apps/api/src/registry/expectation.ts`, issues #958, #774, `UndoLater.tla`]
9. **Start with the plain Anthropic SDK tool runner and SSE; do not iterate over providers and chat UI kits.** The old code went OpenRouter, Vercel AI SDK, then Anthropic SDK, and assistant-ui then AI Elements. [commits `7c4c8451`, `0887875d`, `47367e71`; `apps/api/src/coach/anthropic-runtime.ts`]
10. **Keep a scripted fake Coach runtime from day one; it paid for itself.** All Coach and UI scenarios run with zero provider cost. [`apps/api/src/coach/fake.ts`, `.env.example` `COACH_RUNTIME=fake`, `anthropic-fixture.ts`]
11. **Defer durable background Coach tasks and formal models until a measured need.** The task store, worker, checkpoint tables and 16 TLA+ configs for Coach alone are a large cost for a single-process API with no users. [`apps/api/src/coach/task-store.ts`, `worker.ts`, `CoachTurn.tla`, `CoachTask.tla`, tables `coach_tasks|task_events|task_checkpoints|tool_intents`]
12. **Quotas are cheap if done as per-plan daily turn counters in one table; do that and stop.** Same model for all modes, caps by env. [`.env.example` `COACH_DAILY_TURN_LIMIT_*`, `apps/api/src/coach/usage-store.ts`]
13. **Email OTP plus Google through Better Auth worked, but bind each code to the browser that asked for it and rate-limit sends per address from the start.** [`apps/api/src/auth.ts`, issues #1411, #1401]
14. **Avoid shipping an OAuth/MCP provider for outside agents in the first release.** It added `oauth_*` tables, consent screens, DPoP and CIMD handling, and open security issues, none required by the core product. [`apps/api/src/auth.ts` `oauthProvider`, `apps/api/src/connections/*`, issues #1424, #1425]
15. **Test the built artifact against real Postgres in CI, not only source on PGlite.** Four production-breaking hotfixes came from build and DB differences. [commits `fbeae9ae`, `f62966fd`, `68d0090e`, `f21556a8`, `19a7e52d`; `.github/workflows/ci.yml` `formal-postgres`]
16. **Cap the process overhead.** 218 guards, 169 retirements and 69.5k LOC of scripts coexisted with 43 percent fix commits and 57 percent of fixes repairing same-week code. More guards did not lower the fix rate. [issues #1303, #1310; `scripts/list-checks.mjs`; `scripts/retired`]
17. **No flaky random-seed tests on the merge gate.** Random property tests turned main red on unrelated changes; pin seeds on the gate and run wide fuzz nightly. [issue #1802, #1511]
18. **Fix vocabulary in code at the start (stage ids, Paper vs doc vs page).** The code kept `inbox|prep|sent|live` stage ids while docs said saved/applied/interview/offer/closed for months. [issue #437, `GLOSSARY-MAP.md` overloaded words]
19. **Decide language scope now.** The target users are Vietnamese, yet chrome is English-only and `language: vi` is a stored but non-functional setting. [`AGENTS.md` Product section, `packages/domain/src/account/account.ts`]
20. **Skip billing and Pitch/Proof until demand is seen; a `notify.request` waitlist was the whole monetization surface.** [`packages/domain/src/operations/notify/request/operation.ts`, `billing/get`]

The ask was 10 to 15 lessons; items 16 to 20 are extra and can be dropped if you want the shorter list. Items 1 to 15 are the core set.

## 6. Confidence and gaps

- LOC counts include only files matching ts/tsx/mjs/js/css/sql; test case counts are line-pattern counts of `it(`/`test(` and are approximate (parametrized `.each` counts once).
- I did not run any of the old code, check CI history, or read `docs/plans` and `docs/specs` (present in history, gone from the final tree). The "fits one page" finding is from grep, not exhaustive reading.
- Table count is derived from migration SQL (created minus dropped), not from a live schema.
- Throwaway worktree was created under the scratchpad and removed; nothing in the repo was changed or pushed.
