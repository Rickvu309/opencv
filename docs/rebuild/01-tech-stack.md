# opencv tech stack

This page is a reference. It lists every layer of the rebuilt opencv, the exact package and version picked on 2026-11-29, why it won, the strongest runner-up, and what would make us switch. The architecture that uses these pieces is in [02-architecture.md](02-architecture.md). The order of work is in [03-build-plan.md](03-build-plan.md).

Evidence for every pick lives in `research/`. Each claim below names its source file. `stack-research.md` cites the vendor pages and npm versions it read. `editor-research.md` and `apply-research.md` go deeper on the two hard surfaces. `legacy-report.md` says what the old 1,093-commit codebase (tag `archive/v1`) taught us. `proto-fit/` holds the layout measurement this plan relies on.

## Rules the stack follows

1. **One deployable.** One Node process serves the web app, the API, the Coach streams, the background jobs and the PDF renderer. The old app ran the same shape on Railway. What hurt it was process weight, not the topology (`legacy-report.md` section 3).
2. **One package.** No monorepo, no Turborepo, no packwerk. The old repo had 3,038 files and 69.5k lines of scripts beside 216k lines of product code (`legacy-report.md` section 4). Folders and one import rule replace workspace tooling.
3. **Pin what is young.** Every dependency below 1.0, every editor package, and the AI SDK are pinned to exact versions. Upgrading an editor package re-runs the Vietnamese input matrix.
4. **No paid editor add-ons, no sync engine, no second layout engine.** Each one was weighed and rejected below.
5. **The Brilliant canvas is the design source.** The globally installed `opencv-kit` 2.0.0 encodes the old design. It has five stages (Saved, Applied, Interview, Offer, Closed) where the Brilliant boards have six, and a daily quota where the boards say weekly. Copying its screens would bring back old issue #437 on day one (`apply-research.md` section 10.3). We do not use it.

## Picks at a glance

| Layer                       | Pick                                                           | Version checked                                                | Runner-up                                           |
| --------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------- |
| Language                    | TypeScript                                                     | 7.0.2 (fallback 6.x)                                           | none                                                |
| Runtime                     | Node.js LTS                                                    | 26.13.1                                                        | Bun 1.4                                             |
| Package manager             | pnpm                                                           | 12.23.0                                                        | bun install                                         |
| Web build                   | Vite                                                           | 8.4.0                                                          | none                                                |
| UI library                  | React                                                          | 19.3.1                                                         | none                                                |
| Routing                     | TanStack Router                                                | 1.170.46                                                       | React Router 8.5.3 data mode                        |
| Server state                | TanStack Query                                                 | 5.108.4                                                        | Rocicorp Zero 1.12                                  |
| Server                      | Hono                                                           | 4.13.23                                                        | TanStack Start 1.170                                |
| Database                    | Postgres 17 on Neon, Singapore                                 | n/a                                                            | Supabase                                            |
| ORM and migrations          | Drizzle ORM and drizzle-kit                                    | 0.45.4, exact pin                                              | Kysely                                              |
| Local and test database     | PGlite                                                         | 0.6.1                                                          | Docker Postgres                                     |
| Background jobs             | pg-boss                                                        | 12.40.0                                                        | Inngest                                             |
| Auth                        | Better Auth, `emailOTP` plugin and Google                      | 1.7.29                                                         | Clerk                                               |
| Email                       | Resend, Tokyo region                                           | n/a                                                            | Amazon SES Singapore                                |
| Editor                      | ProseMirror through Tiptap 3 MIT core                          | `@tiptap/core` 3.35.1, `prosemirror-view` 1.44.0               | Structured fields with a rendered page              |
| Change marks                | In-house `insertion` and `deletion` marks (changed 2026-12-03) | n/a                                                            | `@handlewithcare/prosemirror-suggest-changes` 0.1.8 |
| Collab protocol             | `prosemirror-collab`                                           | 1.3.1                                                          | none                                                |
| PDF                         | Playwright Chromium `page.pdf()`                               | 1.65.1                                                         | Cloudflare Browser Rendering                        |
| Word export                 | `docx`                                                         | 9.16.2                                                         | none                                                |
| CV import                   | `unpdf`, `mammoth`, Claude structured output                   | exact pins                                                     | pdf.js heuristics                                   |
| AI client                   | `@anthropic-ai/sdk`                                            | 1.14.0                                                         | Vercel AI SDK 7                                     |
| Models                      | Claude Sonnet 5.5 and Haiku 5.5, Opus 5.5 by plan              | ids `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-opus-5-5` | none                                                |
| Styling                     | Tailwind CSS v4                                                | 4.3.5                                                          | none                                                |
| Primitives                  | Base UI                                                        | `@base-ui/react` 1.9.0                                         | Radix 1.8.1                                         |
| Icons                       | Lucide                                                         | `lucide-react` 1.84.0                                          | none                                                |
| Drag and drop               | Pragmatic drag and drop                                        | 4.0.0                                                          | `@dnd-kit/react` 0.5.3                              |
| Toasts                      | Sonner                                                         | 2.0.8                                                          | none                                                |
| Motion                      | Motion                                                         | 14.14.0                                                        | CSS only                                            |
| Shortcuts                   | `react-hotkeys-hook`                                           | 5.4.0                                                          | none                                                |
| OTP input                   | `input-otp`                                                    | 1.5.0                                                          | none                                                |
| Validation                  | zod                                                            | 4.6.7                                                          | none                                                |
| i18n                        | Lingui                                                         | 6.12.0                                                         | Paraglide JS 3                                      |
| Files                       | Cloudflare R2                                                  | n/a                                                            | S3                                                  |
| Hosting                     | Railway, Singapore, behind Cloudflare                          | n/a                                                            | Fly.io `sin`                                        |
| Errors                      | Sentry                                                         | `@sentry/react` 11.20.0                                        | none                                                |
| Product analytics and flags | PostHog EU, proxied                                            | `posthog-js` 1.455.4                                           | none                                                |
| LLM traces and evals        | Langfuse cloud                                                 | `@langfuse/tracing` 6.1.1                                      | Braintrust                                          |
| Unit and integration tests  | Vitest                                                         | 5.1.2                                                          | none                                                |
| End-to-end and screenshots  | Playwright Test                                                | 1.65.1                                                         | none                                                |
| Lint                        | oxlint, type-aware                                             | 1.95.0                                                         | Biome lint                                          |
| Format                      | Biome                                                          | 2.6.9                                                          | oxfmt                                               |
| CI                          | GitHub Actions in the Playwright Docker image                  | n/a                                                            | none                                                |

The versions come from the npm registry on 2026-11-29 (`stack-research.md`, "How this was researched"). A second check on the same day re-read all 37 pinned versions from npm. Every one matched and none is deprecated.

## Frontend

**Vite 8 single-page app.** Every product screen sits behind login, so server rendering buys cost and no benefit. Coach streams run for minutes, which is simpler in a plain HTTP server than inside a framework's rendering pipeline. The site, which keeps the landing pages from `archive/v1`, is a second Vite entry in `src/site/`, prerendered to HTML at build time and served by the same Hono server, so it gets real HTML, real 404s and a sitemap without a rendering framework (`02-architecture.md`, "The site and the kept landing pages"). TanStack Start lost because its 1.0 is six weeks old and it adds rendering the app does not use. Next.js 16 lost harder: it is not Vite, and it shipped a security release almost every month from August to November 2026 (`stack-research.md` layer 1).

**TanStack Router over React Router 8.** This is a change from `stack-research.md`, which picked React Router 8 only because `opencv-kit` uses it. We do not use the kit. TanStack Router gives typed search params, and Apply's filter chips (W5.9), the open job (W5.4) and the chat in the panel all belong in the URL. Its loaders hand off to TanStack Query directly. The old app ran TanStack Router and Query for 14 weeks, and neither appears in its churn list (`legacy-report.md` section 3). Switch to React Router 8 if TanStack Router's type generation slows the TypeScript 7 build past 10 seconds.

**TanStack Query, no sync engine.** Apply and Paper both have one writer per user, and the Coach writes on the server, so the server stays the source of truth (`stack-research.md` layer 3). Snap-back is prevented by one version rule, not by a sync engine (`apply-research.md` section 4.2). Zero 1.12 needs a separate `zero-cache` service and keeps Neon awake. Electric Cloud is winding down and InstantDB Cloud closes signups. Switch to Zero if offline editing or real collaboration becomes a product goal.

**Tailwind v4 and Base UI.** The Brilliant screens use raw hex values, about 45 fills and 25 text greys. OC-02 collapses them into roughly 7 grey tokens, 4 stage colors, the lavender accent and a radius scale of 4, 6, 8, 10, 14, 18, 22 and 24 (`design-spec.md` section 4). Base UI supplies focus trapping, dismissal, typeahead and ARIA for the menus, dialogs, selects and popovers that the boards draw. It is 1.0-stable and shadcn's default since July 2026. Radix lost because new shadcn components track Base UI.

**Lucide icons.** The design names 53 Lucide icons by layer name, plus about 25 toolbar icons. All of them exist in `lucide-react` (`design-spec.md` section 4).

**Pragmatic drag and drop over `@dnd-kit/react`.** This settles a conflict between two research files. The old board's keyboard drag lost drops under real latency (old issue #339). The new board has no ordering inside a column, so it needs only column-level drop targets, which Pragmatic does with native previews and auto-scroll. Keyboard and screen-reader users move cards with a Move to menu and the `S` shortcut, which is what Atlassian's own accessibility guidance recommends. `@dnd-kit/react` is still 0.x with a beta tag (`apply-research.md` sections 0 and 10). The atlassian.design sidebar shows a "Deprecated" label near the Pragmatic link while npm shows 4.0.0 from September 2026. Gate G2 settles that and runs both libraries on the same board. Switch if Pragmatic is deprecated or drag on 500 cards misses the frame budget.

**Lingui 6 for i18n.** English is the source language and Vietnamese the first translation. ICU plurals cover English ("1 job", "3 jobs"). Vietnamese has only the `other` category. Dates, numbers and currency use `Intl` with `vi-VN` and the zone `Asia/Ho_Chi_Minh`. The research ran these on Node and got `29/11/26`, `1.234.567,89` and `15.000.000 ₫` (`stack-research.md` layer 12). Paraglide 3 lost because its v3 docs had not shipped. The site has about 600 hard-coded English strings and stays English in v1, so it is exempt from the Lingui rule until a Vietnamese site is planned.

## Server

**Hono 4 on Node 26 LTS.** `streamSSE` exposes `onAbort`, so a closed tab stops wasting tokens on a run that is attached to it. Row commands share one typed client generated from the command list (`web/lib/commands.ts`), because Hono's `hc` client can't type a generic `POST /api/commands/:name`. A Node container has no 128 MB cap and no wall-clock limit, so it can run Chromium and pg-boss in-process. Cloudflare Workers lost on both counts (`stack-research.md` layer 2). Bun lost on partial `crypto`, `tls` and `worker_threads` support, which are exactly what auth and PDF libraries use.

**Neon Postgres in Singapore with Drizzle.** Neon's branching gives every pull request its own database. Drizzle has a Better Auth adapter and a PGlite driver. Drizzle 1.0 is still a release candidate (1.0.0-rc.6 on 2026-11-20), so pin 0.45.4 exactly and plan one upgrade PR after 1.0 ships. Supabase lost because its free projects pause after a week and it bundles auth, storage and realtime that this stack already covers. Neon's ownership is in motion because of Databricks' Lakebase push. If that changes pricing, any Postgres 17 host works, since nothing here is Neon-specific beyond branching.

**PGlite for tests, real Postgres for the gate.** PGlite gives every unit and integration test a real Postgres in-process with no Docker. It is not enough on its own. Five of the old app's production outages came from code that passed on source and PGlite but failed as a built artifact on real Postgres (`legacy-report.md` lesson 15). CI therefore runs the end-to-end suite against the built Docker image and a Postgres 17 service container.

**pg-boss for background work.** Long Coach runs, PDF renders, CV imports, reminder emails, the daily quiet sweep and purges are jobs in the same Postgres. A job commits in the same transaction as the data it touches. pg-boss delivers each job at least once, not exactly once, so every handler is safe to repeat. Coach runs start in-process and use pg-boss only to recover, because pg-boss polling would miss the 1.5-second first-event budget. Inngest lost on cost ($99 a month for Pro, with each step billed) and on adding a vendor (`stack-research.md` layer 10).

## Auth and email

**Better Auth with email codes and Google.** The `emailOTP` plugin defaults match the W1 boards: 6 digits, 300 seconds, 3 attempts, and an account is created on first log-in. Users, sessions, usage and waitlist rows all live in our Postgres, so joins stay simple. Clerk lost because it puts a hosted user store and a third-party bundle on the log-in path, and we would mirror its users into Postgres anyway. Better Auth ships security fixes often (1.7.16 fixed 12 issues on 2026-11-03), so pin it and watch its advisories. Two rules come from the old app: bind each code to the browser that asked for it, and rate-limit sends per address from the first day (old issues #1411 and #1401). Google ships for real. W1.2's "isn't ready yet" toast is not built.

**Resend from the Tokyo region.** Resend has no Singapore region. Send from a `mail.` subdomain with SPF, DKIM and DMARC aligned. Inbox placement for Vietnamese providers is unmeasured, so seed-test Gmail, Outlook and two local providers before launch. Amazon SES Singapore is the fallback at $0.10 per 1,000 messages.

## Paper editor

The old app rebuilt Paper five times in 12 weeks: a field editor, BlockNote with Yjs, Word files as the master copy, Tiptap with Yjs, then a custom engine with a hidden textarea. Every version assumed Paper had to be a complete word processor with identical pages on every screen. None of the Brilliant boards ask for that (`editor-research.md` section 1). The picks below follow the boards.

**ProseMirror through the Tiptap 3 MIT core.** One contenteditable keeps the browser's own text input. That is what Vietnamese input methods are built against, and it keeps native spellcheck working with `lang="vi"`. Tiptap supplies the React binding and the toolbar extensions the boards draw: text styles, font, size, color, highlight, alignment, and bullet, numbered and check lists. On top sits a typed CV schema of header, sections, entries and blocks. Every block carries a stable id so the Coach can say "entry 2, bullet 3" instead of character offsets (`editor-research.md` section 8.1). Pin `prosemirror-view` at 1.44.0 or later, past the 1.42.7 Backspace regression in tiptap#8626. `@tiptap/pm` 3.35.1 declares `prosemirror-view ^1.42.6`, which still allows 1.42.7, so the pin is a `pnpm.overrides` entry, not only a direct dependency. If Tiptap's own layer causes an input failure that raw `prosemirror-view` does not, drop Tiptap and keep the schema.

What was rejected, and why:

| Option                                  | Why it lost                                                                                                             |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Paid Tiptap Pages                       | Team plan at $179 a month, still beta, and "a block taller than a page causes an infinite layout loop" per its own docs |
| Tiptap Tracked Changes and AI Toolkit   | Paid add-ons priced by sales, in no plan                                                                                |
| Lexical                                 | No schema validation, no pagination, no tracked changes                                                                 |
| Slate and Plate                         | Vietnamese input reports (slate#5918, plate#3869, plate#3937) and re-renders during composition                         |
| BlockNote                               | Block editor with no page model, and its AI and DOCX packages are GPL or commercial                                     |
| CKEditor 5                              | Track changes is $299 a month on top of Professional, and pagination is export-only                                     |
| Canvas engines and hidden-input engines | Rebuilds the old fifth engine and loses native IME and spellcheck                                                       |
| Yjs                                     | Gave the old app two state models and aborts compositions on remote changes (tiptap#8817)                               |

**Change marks.** Coach changes land as `insertion` and `deletion` marks tagged with a change id and a run id. That matches W4.1, where the old word "three" is struck through in red next to an underlined green "3". `@handlewithcare/prosemirror-suggest-changes` 0.1.8 provides the marks and the apply and revert commands. It is 0.x with a small user base, and its last release was 2025-11-18, more than a year ago. Gate G1b tests it under concurrent typing. If it fails, we write the two marks ourselves. **Changed 2026-12-03:** OC-14 writes the two marks in-house. The library keys on `id`, needs its own `modification` mark and works on an `EditorState`, while the product schema already carries `changeId` and `runId` and the server needs only keep and revert, about 30 lines. G1b's 1,000-run property test passes on the in-house code. Block-level changes (inserted, deleted and moved blocks) are in-house in either case, because inline marks can't wrap a block boundary, so budget several days, not one.

**`prosemirror-collab` for sync.** The server keeps one ordered step log per Paper, so the Coach can edit while the tab is closed. This part of the old fifth engine worked and caused none of the rewrites (`editor-research.md` section 8.6).

**Runner-up: structured fields with a rendered page.** Each field is a plain input placed over its spot, and the page is the export renderer's output, as Reactive Resume v6 does it. Fit and PDF then agree by construction and Vietnamese input is ordinary form input. It loses typing directly on the page, which W4.1 and W4.11 draw. Switch if gate G1a fails for macOS Telex, Unikey or EVKey in Chrome, or a phone keyboard, and three days of diagnosis do not fix it.

## Export, import and fit

**Chromium is both the layout engine and the judge.** The editor and the server's print HTML load the same template CSS and the same self-hosted WOFF2 files. The worker builds the print HTML from the document and loads it with `page.setContent`, so headless Chromium never needs a login. It prints with `page.pdf()` and `preferCSSPageSize: true`, and its measurement is the authoritative "fits one page" verdict.

This was measured, not assumed. The same Vietnamese CV laid out in Chromium, WebKit and Firefox broke lines identically in 400 of 400 random Vietnamese paragraphs, with both Inter and Be Vietnam Pro (`proto-fit/stress.mjs`). With fractional line heights, page height spread by 20 px across engines. With whole-pixel line heights, Chromium and WebKit agreed exactly and Firefox was 3.5 px taller (`editor-research.md` section 4). Chromium's PDF had the same height and line count as Chromium on screen. `pdftotext` read the Vietnamese back in order and in NFC, and `pdffonts` showed subset fonts with ToUnicode maps. So the template CSS uses whole pixels only, and the editor shows a tolerance band of "Fits", "Almost full" or "N lines over". These measurements ran on one Mac in headless engines. Real Safari, Windows font rendering and a near-boundary corpus are gate G1c.

`@react-pdf/renderer`, Typst and PDFKit lost because each is a second layout engine whose line breaks can disagree with the editor's. `@react-pdf/renderer` also has a 2026 history of breaking Vietnamese diacritics (react-pdf#3381).

**DOCX from the document JSON.** The `docx` package builds Word files from the schema, not from HTML. The download is labeled as an editable copy whose layout may differ, which W4.16 already implies with "If a form asks for .docx".

**Import.** The text layer comes out with `unpdf` or `mammoth`. Claude structured output maps it into the CV schema, and a review screen lists every line it could not place. Vietnamese headings such as "Kinh nghiệm làm việc" defeat English keyword heuristics, so the model step is the main path (`editor-research.md` section 7).

**Fonts.** Inter is the default because it carries 3,193 of the 3,250 text rows in the design. Every family in the Font menu must be open-licensed and Vietnamese-complete. Inter, Be Vietnam Pro, Noto Sans and Noto Serif, Roboto, Lora, Montserrat, Merriweather, EB Garamond, Source Sans 3, IBM Plex Sans, Lexend and Nunito all qualify. W4.7 also lists Calibri, Comic Sans MS, Times New Roman, Consolas and Tahoma, which the server cannot embed. Those names map to open lookalikes: Carlito, Comic Neue, Tinos, Inconsolata and PT Sans. Body line height stays at 1.5 or more, and 1.65 for Be Vietnam Pro and Merriweather, so stacked marks never clip.

## Coach

**`@anthropic-ai/sdk` directly, with our own event protocol.** This is a change from `stack-research.md`, which picked Vercel AI SDK 7. Two facts decide it:

- A Coach run must survive a closed tab and must write to Paper and Apply on the server. So the run is a server job that persists every event to Postgres, and the browser tails those events over SSE. Once the server owns the stream, `useChat` has little left to do.
- The old app moved from OpenRouter to AI SDK to the Anthropic SDK in ten weeks and ended on the Anthropic SDK (`legacy-report.md` lesson 9).

The direct SDK gets new Claude API features on day one, such as effort, thinking settings and prompt caching. The run loop is about 200 lines we own. Switch to AI SDK 7 only if a second model provider becomes a requirement.

**Models by plan, set by an eval.** The billing board says Free runs "the basic model" and Pro a "stronger Coach model". The starting map is Free on Claude Haiku 5.5 and Pro on Claude Sonnet 5.5, with Claude Opus 5.5 for hard runs such as a full CV rewrite. Gate G3 runs a 20-case Vietnamese and English eval on all three and sets the final map. Forced `tool_choice` is rejected by Sonnet 5.5 and Opus 5.5, so tools use `auto` with `strict: true` schemas. Strict schemas support `anyOf` but not `oneOf`, recursion, or length and numeric limits, per the bundled Claude API reference. zod 4.6.7 emits `oneOf` for a discriminated union (checked on 2026-11-29), so a schema step rewrites it, and tool names use underscores (`job_move`), not dots. **Gate G3 result, 2026-11-30:** Haiku 5.5 failed the bar (16/20, 1 invented fact) and Sonnet 5.5 passed (18/20, 0 invented), so Free runs on Sonnet 5.5 and Pro adds Opus 5.5 for hard runs. Haiku 5.5 keeps capture and import. See `spikes/g3.md`.

**Cost and the weekly limit.** The estimate assumes 15 turns a week, 3 model calls each and a cached 9k-token prefix. That gives about $0.05 a week on Haiku 5.5, $0.99 on Sonnet 5.5 and $1.99 on Opus 5.5 per active user (`stack-research.md` layer 7). Pro at $9 a month is about $2.08 a week. These numbers are arithmetic on guessed usage, so the weekly limit is counted in dollars from each response's `usage` field, not in turns. "38% used" is the ledger total divided by the plan's weekly budget. The week resets Monday 07:00 in the user's zone, which is what W2.6 and W6.2 say.

**Langfuse for traces and evals.** It has a documented OpenTelemetry path. The eval suite itself is Vitest cases that run the Coach on fixed CVs and assert on the change sets, such as "no invented employer" and "dates unchanged". A live-model eval job runs on a manual CI trigger.

**A fake runtime from day one.** A scripted runtime that emits the same events and calls the same tools as the real one is what let the old app test every Coach flow at zero model cost (`legacy-report.md` lesson 10).

## Payments

v1 ships the waitlist only. W6.7 to W6.9 draw Pro as full with a waitlist, so no billing code is needed to match the design. Stripe does not list Vietnam as a supported business country. When Pro opens, payOS VietQR prepaid passes come first, and Polar follows as merchant of record for cards (`stack-research.md` layer 9). Nobody has read payOS's developer docs or the Vietnamese e-invoice decree, so a separate payment plan owns those questions.

## Hosting and operations

**One Docker image on Railway in Singapore.** The image holds the Hono server, the built app, Playwright Chromium and the pg-boss worker. Neon runs in `aws-ap-southeast-1` in the same metro. Cloudflare sits in front for DNS and CDN and has points of presence in Hanoi and Ho Chi Minh City. R2 stores uploads and exported PDFs, with free egress. The site, the app and the API share one origin, `https://opencv.me`, so auth cookies stay first-party and there is no CORS. `app.opencv.me` and `www.opencv.me` redirect to it with a 301. Production `opencv.me` serves the old `archive/v1` build today, so moving DNS is a separate operator step with a data decision and a rollback (`02-architecture.md`, "Production cutover").

Run two replicas. Each replica listens on Postgres `LISTEN` for changes the other one wrote (`pg_notify` inside the writer's transaction), which is how live board updates, Coach edits and run events cross replicas. A BroadcastChannel would reach only tabs in one browser. Drain in-flight SSE streams on deploy. Make Coach runs resumable from Postgres so a restart loses no work. Railway was the old host, and its deploys were not on the old churn list. Fly.io in Singapore is an equal alternative. Vercel lost because it splits one process across three vendors to work around duration and binary limits (`stack-research.md` layer 10).

**Environments.** There are four:

- Local runs PGlite and the fake Coach.
- Each pull request gets a preview with a Neon branch, the fake Coach and a mock OIDC provider, because Google allows no wildcard redirect URIs.
- Staging deploys every merge to `main`, with real Google log-in and the real Coach on a small budget.
- Production runs the real Coach.

The old app had no staging and treated a merge as a production deploy, which put five outages in front of users (`legacy-report.md` section 3). Production deploys from a tag the operator pushes, not from every merge.

**Observability.** Sentry for errors. PostHog for analytics, session replay and feature flags, proxied through our domain because it has no Asia region. Langfuse for LLM traces.

## Tooling

- **Lint and format.** oxlint with type-aware rules catches floating promises in stream code. Biome formats, since oxfmt is still 0.x.
- **Tests.** Vitest 5 runs unit and integration tests on PGlite. Playwright 1.65 runs end-to-end tests and `toHaveScreenshot` at 1440x900 and 1280x800 inside its own Docker image, so baselines match across machines.
- **Design parity script.** It exports each Brilliant board, renders the matching route with fixture data, and writes a pixelmatch diff image. A person reviews the diffs. Font antialiasing makes exact equality unrealistic, so this is not a CI gate.
- **Gate seeds.** Property tests on the merge gate use fixed seeds. Wide random fuzzing runs nightly, because random seeds turned the old `main` red on unrelated changes (old issue #1802).
- **Process budget.** The old repo ran 218 guards and 169 retirement records, and its fix-commit rate still hit 43% (`legacy-report.md` lesson 16). A new guard needs a written incident that it would have caught.
