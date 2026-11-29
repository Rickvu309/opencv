# opencv stack research

Date: 2026-11-29. Goal: rebuild opencv from a blank repo as a desktop-first, login-gated web app for Vietnamese students and new graduates. It has four surfaces: sign-in, Coach, Paper and Apply, plus Settings. This report picks one option per layer, names the strongest runner-up, and lists the risks.

## How this was researched

- Versions marked "npm" come from `https://registry.npmjs.org/<pkg>/latest` or `/-/package/<pkg>/dist-tags`, fetched on 2026-11-29.
- Other claims cite the page that was read. Six research subagents read most of these pages. I re-checked the load-bearing ones myself: Stripe country support, Railway regions, Tiptap Pages, Claude pricing, and every npm version in the tables.
- "Unverified" means nobody read a primary source for the claim. Treat those as guesses.

## Picks at a glance

| Layer | Pick | Runner-up |
|---|---|---|
| 1. Framework | Vite 8 SPA + React Router 8 (data mode) | TanStack Start 1.x |
| 2. Server, runtime | Hono 4 on Node 26 LTS, one container | Hono on Cloudflare Workers + Durable Objects |
| 3. Database | Neon (Singapore) + Drizzle (pinned) + PGlite; no sync engine | Supabase; Prisma |
| 4. Auth, email | Better Auth (email OTP, Google, Drizzle) + Resend (Tokyo) | Clerk |
| 5. Editor | Tiptap 3 MIT core, CV schema, suggestion marks, single A4 sheet | Paid Tiptap Pages + Tracked Changes |
| 6. Export | Playwright Chromium `page.pdf()` on the editor's HTML/CSS; `docx` | `@react-pdf/renderer` |
| 7. AI | AI SDK 7 + `@ai-sdk/anthropic`; Haiku 5.5 / Sonnet 5.5 / Opus 5.5 by plan | Anthropic SDK with a manual loop |
| 8. UI | Tailwind 4 + kit on Base UI; Lucide; `@dnd-kit/react`; cmdk; Sonner; Motion | Radix; Pragmatic DnD |
| 9. Payments | Waitlist now; payOS VietQR prepaid passes; Polar later for cards | Polar only |
| 10. Hosting, ops | Railway Singapore container + Cloudflare CDN + R2 + pg-boss + Sentry + PostHog + Langfuse | Vercel `sin1` + Inngest |
| 11. Tooling | pnpm 12, TS 7, Vitest 5, Playwright 1.65, oxlint + Biome format, single package | Argos; Biome only |
| 12. i18n | Lingui 6 + `Intl` (`vi-VN`, `Asia/Ho_Chi_Minh`) | Paraglide JS 3 |

## Constraint that shapes everything: opencv-kit already exists

`opencv-kit` 2.0.0 is installed globally on this machine (`opencv --version`). It copies shadcn-style source components and 11 full screens into a project. The screens are apply-board, apply-list, apply-calendar, job-detail, inbox, coach, paper, paper-doc, jobs, settings and sign-in.

Its scaffold (`opencv new`) is Vite, React 19, Tailwind v4, `react-router` and `lucide-react`. Its dependency map pins `react-router ^7.6.0`, `vite ^6.3.5`, `tailwindcss ^4.1.8` and `typescript ~5.8.3` (see `opencv-kit/src/code/registry.js`).

Its components are hand-rolled. Dialog, Menu and Select have no primitive library underneath. Its rules (`opencv rules`) settle the product decisions:

- Free and Pro plans, with Pro at $9.
- A "Free" model pill that opens Free, Light and Max.
- Usage shown only as percentages.
- Coach shows its steps.

Because of this, any frontend pick that leaves Vite and react-router throws away a working design kit. That pushed Layer 1 hard.

Design drift to resolve before building:

- The brief lists the Apply columns as Not now, Maybe?, Applied, Interview, Offer, Closed. Kit rules list the stages as Saved, Applied, Interview, Offer, Closed.
- The brief says the quota "resets Monday" (weekly). The kit's limit copy says "Resets at 7:00" (daily).
- The kit's npm pins are a major version behind current: react-router 7 vs 8.5.3, Vite 6 vs 8.4.0, TypeScript 5.8 vs 7.0.2. Upgrade the kit's scaffold once rather than pin the app to old majors.

---

## 1. App framework and routing

| | |
|---|---|
| **Pick** | Vite 8 SPA + React Router 8 in data mode (`createBrowserRouter`), built to static assets that the Hono API (Layer 2) serves from the same origin. The marketing page is a separate static build, or prerendered routes. |
| **Version verified** | `vite` 8.4.0, `react-router` 8.5.3 (published 2026-11-24, v8.0.0 published 2026-06-17), npm. `@tanstack/react-start` 1.170.0, `next` 16.4.6, npm. |
| **URLs** | https://reactrouter.com/start/modes, https://remix.run/blog/react-router-v8, https://tanstack.com/blog/tanstack-start-1-0, https://nextjs.org/blog/next-16-4 |
| **Why** | The app sits behind login, so SSR buys nothing but cost and complexity. opencv-kit is Vite + react-router, so its 11 screens drop in unchanged. Coach streams for minutes. Keeping that stream in one plain HTTP server is simpler than routing it through a framework's SSR pipeline. React Router 8 needs Node 22.22+, React 19.2.7+ and Vite 7+ (modes page). |
| **Runner-up** | TanStack Start 1.x. Its `createServerFn` streams through `async function*` and `ReadableStream`. It deploys to Node, Bun, Cloudflare, Vercel, Netlify and Railway, and it is a Vite plugin, so the kit still fits. |
| **Why it lost** | Its 1.0 landed 2026-10-13 (subagent, from the TanStack blog), six weeks ago, and it releases very fast. It adds an SSR layer this app doesn't need. Its type-safe server functions are the one real gain, and Hono RPC (Layer 2) covers most of that. Next.js 16 lost harder. It isn't Vite, so the kit's Vite and react-router assumptions break, and its blog shows a security release almost every month from Aug to Nov 2026. |
| **Risk** | You lose framework-managed SSR data loading, so TanStack Query (Layer 3) does the fetching. Ship one image: Hono serves the built SPA assets from the same origin as the API, which keeps auth cookies first-party (Layer 10; Hono's Node static serving was not re-read this session). The kit pins react-router 7, so check the v7-to-v8 route API once. The marketing page needs real HTML for SEO, so prerender it or build it as its own static site. |

## 2. API/server and runtime

| | |
|---|---|
| **Pick** | Hono 4 on Node 26 LTS, in one long-lived container in Singapore (Layer 10). Use Bun only as a local dev/test runner if wanted. |
| **Version verified** | `hono` 4.13.23 (npm, 2026-11-26 release). Node 26.13.1 "Lithium" LTS (https://nodejs.org/dist/index.json). Bun 1.4.5. |
| **URLs** | https://hono.dev/docs/helpers/streaming, https://hono.dev/docs/guides/rpc, https://developers.cloudflare.com/workers/platform/limits/, https://bun.com/docs/runtime/nodejs-compat |
| **Why** | Hono's `streamSSE` and `stream` helpers expose `onAbort`, so a closed tab can cancel a Coach run. The `hc` RPC client shares route types with the SPA. A Node process has no wall-clock or 128 MB cap, and it can run headless Chromium for PDF export (Layer 6) and a pg-boss worker (Layer 10) in the same image. Hono is runtime-portable, so moving to Workers later is a deploy change, not a rewrite. |
| **Runner-up** | Hono on Cloudflare Workers + Durable Objects. Wall clock is unlimited while the client stays connected. CPU is 30 s by default, 5 min max on Paid. Cloudflare has Hanoi and Ho Chi Minh City PoPs (https://www.cloudflare.com/network/). |
| **Why it lost** | 128 MB per isolate. `child_process`, `worker_threads` and `vm` are stubs, so no in-process Chromium; you would need Browser Rendering for PDFs. Durable Objects add design work for resumable runs. The Vietnam PoPs help static assets more than the API, which is bound to LLM and Postgres latency in Singapore and the US anyway. |
| **Risk** | One container means one region and a deploy story you own: health checks, graceful drain of in-flight SSE streams. Bun lost on partial `crypto`, `tls` and `worker_threads` per its compat page. It might work fine, but auth and PDF libraries are the wrong place to find out. |

## 3. Database, ORM and sync

| | |
|---|---|
| **Pick** | Neon Postgres in `aws-ap-southeast-1` (Singapore), Drizzle ORM pinned to an exact version, drizzle-kit SQL migrations committed to git, and PGlite for local dev and tests. No sync engine. Use TanStack Query optimistic mutations plus a server-side change log for undo. |
| **Version verified** | `drizzle-orm` latest 0.45.4, with 1.0 still in RC (1.0.0-rc.6 on 2026-11-20 per the Drizzle releases page). `@electric-sql/pglite` 0.6.1, `@tanstack/react-query` 5.108.4, `prisma` latest tag 8.0.0-rc.36 (stable 7.10.1 sits under the `prev` tag), all npm. |
| **URLs** | https://neon.com/pricing, https://neon.com/docs/introduction/regions, https://orm.drizzle.team/docs/latest-releases, https://orm.drizzle.team/docs/connect-pglite, https://zero.rocicorp.dev/docs/connecting-to-postgres, https://electric.ax/blog/2026/08/11/electric-joining-databricks, https://www.instantdb.com/essays/instant_team_joins_openai |
| **Why** | Neon has Singapore, a free tier (100 CU-h and 1 GB per project) and branching, which gives you a database per PR preview. Drizzle is the schema-in-TypeScript ORM that Better Auth's adapter and PGlite both support. PGlite gives every test a real Postgres in-process, with no Docker. |
| **Runner-up** | Supabase (Singapore, Pro $25/mo). Prisma was the runner-up ORM. |
| **Why it lost** | Supabase's free projects pause after a week idle, and it bundles auth, storage and realtime that this stack replaces. Prisma's npm `latest` tag is currently an RC of v8, so a fresh `npm i prisma` installs a pre-release. Kysely is fine but leaves migrations and schema types to you. |
| **Sync verdict** | Not worth it for v1. The app is single-user per document. Coach edits land on the server, so the server must stay the source of truth. Undo is a server change log either way. Rocicorp Zero is 1.x (`@rocicorp/zero` 1.12.0) but needs a separate zero-cache service and logical replication, and it keeps Neon awake (Zero docs), which cancels scale-to-zero. Electric Cloud is winding down after joining Databricks. InstantDB Cloud has closed signups and shuts down 2027-08-31. Convex means leaving Postgres. Liveblocks caps storage per room and is a collaboration layer, not a database. Revisit Zero if multi-device live sync or real collaboration becomes a goal. |
| **Risk** | Neon's ownership is in motion. Its blog shows a Databricks "Lakebase" push, and Electric (the PGlite authors) joined Databricks. Nobody verified whether a Neon acquisition closed. Drizzle 1.0 RCs carry breaking changes, so pin. Neon free tier has cold starts (scale-to-zero after 5 min, not configurable on Free). |

## 4. Auth and email

| | |
|---|---|
| **Pick** | Better Auth with the `emailOTP` plugin, the Google social provider and the Drizzle adapter. Mail goes through Resend from a dedicated subdomain (for example `mail.<domain>`) with SPF, DKIM and DMARC aligned. Use `input-otp` for the 6-digit code field. |
| **Version verified** | `better-auth` 1.7.29 (npm; 1.8.0-beta under `beta`). `input-otp` 1.5.0 (npm). Resend pricing: Free 3,000/mo and 100/day, Pro $20 for 50k. |
| **URLs** | https://www.better-auth.com/docs/plugins/email-otp, https://www.better-auth.com/docs/adapters/drizzle, https://www.better-auth.com/blog, https://clerk.com/pricing, https://workos.com/pricing, https://resend.com/pricing, https://resend.com/docs/dashboard/domains/regions |
| **Why** | Users, sessions and quotas live in your own Postgres. The quota, Pro waitlist and account deletion all join against the user row, which is simplest when you own it. The OTP plugin defaults (6 digits, 300 s expiry, 3 attempts, auto sign-up) match the kit's sign-in screen (email, 6-digit code, verifying, wrong code, welcome). Better Auth now stewards Auth.js (announced 2025-09-22) and joined Vercel on 2026-07-07 (its blog), so it is the default TypeScript auth library. |
| **Runner-up** | Clerk (Hobby 50,000 MRUs free, Pro $25/mo). WorkOS AuthKit is even cheaper (1M MAU free). |
| **Why it lost** | It puts a hosted user store and a third-party JS bundle on the critical sign-in path, and you mirror users back into Postgres anyway for quotas and job data. Its prebuilt UI fights the kit's sign-in screen. Auth.js never shipped a stable v5. |
| **Deliverability** | Resend's sending regions are us-east-1, eu-west-1, sa-east-1 and ap-northeast-1 (Tokyo), with no Singapore, so pick Tokyo. Gmail requires SPF or DKIM for every sender, and SPF + DKIM + DMARC above 5,000/day. Keep spam rate under 0.3%. Nobody found inbox-placement data for Vietnamese providers. Seed-test Gmail, Outlook and a few local addresses before launch. Treat Google sign-in as the primary path and the OTP as the fallback, since most students already have Gmail. |
| **Risk** | Better Auth ships security fixes often: 1.7.16 fixed 12 issues on 2026-11-03. Pin it and subscribe to advisories. OTP delays in Vietnamese inboxes are unmeasured. Amazon SES in Singapore is the fallback sender at $0.10 per 1,000. |

## 5. Rich text editor for Paper

| | |
|---|---|
| **Pick** | Tiptap 3 core (MIT) with a custom CV schema. Nodes are `section`, `entry` (title, org, place, date range) and `bullet`, and cover letters use a plain flow schema. Two suggestion marks, `insertion` and `deletion`, come from `@handlewithcare/prosemirror-suggest-changes`, or are written in-house if that plugin doesn't hold up. Every Coach edit is one ProseMirror transaction tagged with a `changeId`, so each change undoes on its own. Accept and reject come from the suggestion marks. The page is one fixed A4 sheet (210 x 297 mm at 96 dpi) with a visible page-end guide and a "fits one page" flag. There is no live multi-page pagination in v1. |
| **Version verified** | `@tiptap/core` 3.35.1 (npm). `@handlewithcare/prosemirror-suggest-changes` 0.1.8 (npm). `tiptap-pagination-plus` 3.1.0, MIT (npm). `lexical` 0.53.0, `platejs` 53.5.2, `@blocknote/core` 0.57.0 (npm). |
| **URLs** | https://tiptap.dev/pricing, https://tiptap.dev/docs/pages/getting-started/overview, https://tiptap.dev/docs/editor/extensions/functionality/tracked-changes, https://blocknotejs.org/docs/features/export/pdf, https://lexical.dev/docs/intro, https://github.com/udecode/plate/blob/main/LICENSE |
| **Why** | Tiptap gives you ProseMirror's schema, transactions and undo history, plus a React layer and MIT toolbar extensions: text style, font family and size, color, highlight, text align, lists and task lists. That covers the toolbar in the design. Structured CV nodes let Coach target "entry 2, bullet 3" instead of free-text offsets, so its edits stay valid and undoable. The design is one A4 page, and CVs and cover letters are meant to fit one page. That makes a single sheet with an overflow warning the honest UI. Real pagination is needed only for documents nobody should be writing here. |
| **Runner-up** | Paid Tiptap: Pages, Tracked Changes and the AI Toolkit. |
| **Why it lost** | Pages ("Page-based layouts") needs the Team plan at $179/mo ($149 billed annually). Tracked Changes and the AI Toolkit are add-ons in no plan, priced by sales (https://tiptap.dev/pricing). The Pages docs say it is in active development and tell you to pin exact versions, because minor releases may break. Oversized blocks can loop the layout and freeze the editor, and the docs call that a hard limit. Browser-print integration isn't supported. Plate has free MIT suggestion and AI plugins but no pagination, and it means a Slate stack. BlockNote is a block editor with no page model, and its `xl-` export and AI packages are GPL-3.0 or commercial. Lexical gives you neither pagination nor suggestions. |
| **Risk** | (1) Vietnamese IME input. Telex and VNI through Unikey, EVKey or OpenKey rewrite the previous characters with synthetic backspaces. Search results show that pattern breaking other web editors: Prismic, NocoBase and Obsidian (https://community.prismic.io/t/cannot-input-text-with-vietnamese-input-source-unikey/16350, https://forum.obsidian.md/t/cursor-moved-to-previous-word-line-when-typing-in-vietnamese/81085; search results, not read in full). Nobody tested ProseMirror against this. Spike it in week one on Windows Chrome, Edge, macOS Safari and Chrome, with Unikey, EVKey and the built-in macOS Telex. (2) The suggestion plugin is 0.x with 63 stars. Budget a few days to write the marks yourself if it fails. (3) Normalize all text to NFC on paste, input and save, so stacked marks don't split across two code points. |

## 6. PDF and DOCX export with Vietnamese text

| | |
|---|---|
| **Pick** | PDF: headless Chromium via Playwright `page.pdf()` in the same Node container as the API. It prints a server-rendered HTML copy of the document (Tiptap JSON rendered to HTML with the editor's schema) that loads the same CSS file and the same self-hosted WOFF2 fonts as the editor, with `@page { size: A4; margin: 0 }`. DOCX: the `docx` package, mapped from the same JSON, labeled "editable copy, layout may differ". Fonts: Be Vietnam Pro, Inter and Noto Serif, self-hosted with the full Vietnamese range, not only Google's split subsets. |
| **Version verified** | `playwright` 1.65.1, `docx` 9.16.2, `@react-pdf/renderer` 4.9.2, `@myriaddreamin/typst.ts` 0.7.0, `pagedjs` 0.4.3, `@sparticuz/chromium` 158.0.0 (npm). Cloudflare Browser Rendering Paid: 10 h/month included, then $0.09/h. |
| **URLs** | https://developers.cloudflare.com/browser-rendering/pricing/, https://developers.cloudflare.com/browser-rendering/limits/, https://github.com/diegomura/react-pdf/issues/3381, https://github.com/typst/typst/releases, https://www.browserless.io/pricing |
| **Why** | The "fits one page" promise only holds if the editor and the export use the same layout engine. Chromium printing the same HTML and CSS is the only option here where that is true by construction. Google Fonts CSS for all three families declares the same Vietnamese range (`U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB`), per the research subagent. Self-hosting one subset per family that includes Latin, Latin Extended and that range keeps editor, print and DOCX on identical glyphs. Chromium embeds and subsets fonts in the PDF itself. |
| **Measurement** | Make the server's Chromium the authority. On each debounced save, the server lays out the print HTML and returns `fitsOnePage` and the overflow height in mm. The editor shows a fast client estimate by measuring `scrollHeight` of the same sheet element, then confirms it with the server value. The export renders the exact HTML that was measured. |
| **Runner-up** | `@react-pdf/renderer`. It needs no browser binary and renders anywhere. |
| **Why it lost** | It is a second layout engine, so line breaks differ from the editor and "fits one page" can lie. It has a 2026 history of breaking diacritics with custom fonts. Textkit applied NFD and placed marks without the font's GPOS (issue 3381). A later fix narrowed NFD to complex scripts, but nobody confirmed Vietnamese stacked marks on 4.9.2. Typst has excellent shaping but is also a separate engine, and you would maintain a second template per CV design. Paged.js is unnecessary because Chromium supports `@page` natively. Cloudflare Browser Rendering is the fallback if the API ever moves to Workers. |
| **Risk** | Users edit in Safari, Firefox or Chrome, but the authority is server Chromium. Text can wrap a few pixels differently across engines, so the client estimate can disagree near the boundary. Show "fits one page" from the server value and keep a small tolerance band ("Almost full"). Chromium adds about 300-500 MB to the container image (guess, not measured) and needs a browser pool, so cap concurrency with a queue (Layer 10). DOCX Vietnamese output and Word's reflow are untested. Test it with Word on Windows, Google Docs import and LibreOffice. |

## 7. AI layer

| | |
|---|---|
| **Pick** | Vercel AI SDK 7 (`ai` + `@ai-sdk/react` `useChat`) with `@ai-sdk/anthropic`, running the tool loop inside the Hono API. Coach tools are typed and strict: `read_document`, `propose_document_edit` (returns a change set with a `changeId`), `move_job`, `update_job`, `add_step`, `fetch_job_post`, `read_attachment`. Uploaded CV PDFs go in as Claude document blocks. Job URLs are fetched server-side with an allowlist and size cap, or through Anthropic's web fetch tool. The model maps to the kit's pill: Free is Claude Haiku 5.5 (`claude-haiku-5-5`), Light is Claude Sonnet 5.5 (`claude-sonnet-5-5`), and Max is Claude Opus 5.5 (`claude-opus-5-5`). Fable 5.2 is not used for Coach. |
| **Version verified** | `ai` 7.0.184 (7.0.0 published 2026-06-25), `@ai-sdk/anthropic` 4.0.111, `@anthropic-ai/sdk` 1.14.0, `@anthropic-ai/claude-agent-sdk` 0.3.332, `@mastra/core` 1.86.0 (npm). Pricing below is from the Claude pricing page, which I read myself. |
| **URLs** | https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage, https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0, https://ai-sdk.dev/docs/ai-sdk-core/testing, https://ai-sdk.dev/providers/ai-sdk-providers/anthropic, https://platform.claude.com/docs/en/about-claude/pricing.md, https://platform.claude.com/docs/en/build-with-claude/pdf-support.md, https://code.claude.com/docs/en/agent-sdk/overview, https://langfuse.com/docs/observability/get-started |
| **Why** | The design's pieces map onto AI SDK 7 primitives. The "Worked for 38s" step trace comes from typed `tool-<name>` UI parts with `input-streaming`, `approval-requested` and `output-available` states. The per-change accept and undo comes from tool approval (`toolApproval` plus `addToolApprovalResponse`). Streaming text comes from `createUIMessageStreamResponse`, which returns a plain `Response` that Hono can send. The provider passes Anthropic prompt caching through `providerOptions.anthropic.cacheControl`. `MockLanguageModelV4` and `simulateReadableStream` in `ai/test` give you deterministic streams for local dev and tests. |
| **Runner-up** | `@anthropic-ai/sdk` directly, with a manual tool loop. |
| **Why it lost** | It has no UI message protocol, so you would hand-roll the stream format, tool-part states and the approval round-trip that `useChat` already gives you. Its tool runner is still beta, and the docs point to a manual loop when you need human approval. It keeps two advantages: day-one access to new API features, and exact Anthropic types. Keep it as the escape hatch for Batches (nightly extraction at 50% off) and token counting. The Claude Agent SDK lost because it is Claude Code as a library: a per-session process with filesystem and bash tools, built to run "in a process you operate". That is the wrong shape for a multi-tenant web app. Mastra lost because it adds a framework layer over what AI SDK already does. |
| **Risk** | AI SDK majors move fast (v7 is five months old), and the provider can lag new Claude API features such as fallbacks, effort and threads. Pin `ai`, `@ai-sdk/react` and `@ai-sdk/anthropic` together. Claude Opus 5.5 and Sonnet 5.5 reject forced `tool_choice` (`any`/`tool`), so use `auto` plus `strict: true` tools (claude-api skill, cached 2026-11-03). Long runs must survive a closed tab: run the loop as a server-side job that persists UI parts to Postgres, and have the SSE endpoint tail them, instead of tying the run to one HTTP request. |

**Cost per active user per week.** Prices per MTok are input / 5-minute cache write / cache read / output: Haiku 5.5 $0.10 / $0.125 / $0.01 / $0.50 (prompts up to 100k tokens), Sonnet 5.5 $2 / $2.50 / $0.10 / $10, Opus 5.5 $4 / $5 / $0.20 / $20, Fable 5.2 $8 / $10 / $0.20 / $40 (pricing page). PDF pages cost about 1,500 to 3,000 text tokens each, plus image tokens, and the limits are 128 MB and 600 pages per request (PDF support page). The minimum cacheable prefix is 512 tokens on these models (research subagent, from the prompt-caching page).

The usage assumption is a guess, not measured: 15 Coach turns a week, 3 model calls per turn, 12k input per call (9k of it a cached system, tools and document prefix), and 800 output tokens per call. That gives 45 calls a week: 15 cache writes of 9k, 30 cache reads of 9k, 135k uncached input and 36k output.

| Model | Arithmetic (USD) | Per week | Per month |
|---|---|---|---|
| Haiku 5.5 | 0.135 x 0.125 + 0.27 x 0.01 + 0.135 x 0.10 + 0.036 x 0.50 | $0.05 | $0.22 |
| Sonnet 5.5 | 0.135 x 2.50 + 0.27 x 0.10 + 0.135 x 2 + 0.036 x 10 | $0.99 | $4.30 |
| Opus 5.5 | 0.135 x 5 + 0.27 x 0.20 + 0.135 x 4 + 0.036 x 20 | $1.99 | $8.60 |
| Fable 5.2 | 0.135 x 10 + 0.27 x 0.20 + 0.135 x 8 + 0.036 x 40 | $3.92 | $17.00 |

Reading the table (inferred):

- Free on Haiku 5.5 costs about 5 cents a week per active user, so a generous Free quota is affordable.
- Pro at $9/month is about $2.08 a week. That covers a typical Sonnet 5.5 user with margin. A heavy Max (Opus 5.5) user would use up the whole subscription, so the quota must exist and must be denominated in dollars, not turns.
- Thinking tokens bill as output and are not in this estimate. Neither are PDFs or job pages. Vietnamese text may tokenize heavier than English, which is unmeasured.
- Meter real cost from each response's `usage` (cache reads, cache writes, input, output) into a per-user weekly ledger from day one. The "38% used" figure is ledger total divided by weekly budget. The week resets Monday 00:00 `Asia/Ho_Chi_Minh`.

**Evals and fakes.**

- Use Langfuse (`@langfuse/tracing` 6.1.1, OTel, with a documented AI SDK 7 integration) for traces and datasets.
- Build a small in-repo eval suite: Vitest cases that run Coach on fixed Vietnamese and English CVs and assert on the structured change sets, such as "no invented employer" and "dates unchanged".
- Evalite is deprecated on npm and points to Langfuse.
- For local dev and CI, record real Anthropic responses once to JSON fixtures and replay them through `MockLanguageModelV4`. Gate a live-model eval job behind a manual CI trigger.

## 8. UI kit, icons, drag and drop, shortcuts, toasts, motion

| | |
|---|---|
| **Pick** | Tailwind CSS v4 with the kit's `opencv.css` theme. Rebuild the kit's hand-rolled Dialog, Menu, Select, Popover, Switch and Combobox on Base UI (`@base-ui/react`). Icons: `lucide-react`. Drag and drop: `@dnd-kit/react`. Command palette: `cmdk`. Shortcuts: `react-hotkeys-hook`. Toasts: Sonner. Animation: `motion`, only where CSS transitions can't do it. OTP field: `input-otp`. |
| **Version verified** | `tailwindcss` 4.3.5, `@base-ui/react` 1.9.0 (1.0 stable 2025-12-11; the old `@base-ui-components/react` name is deprecated and stuck at 1.0.0-rc.0), `lucide-react` 1.84.0, `@dnd-kit/react` 0.5.3, `cmdk` 1.1.1, `react-hotkeys-hook` 5.4.0, `sonner` 2.0.8, `motion` 14.14.0, all npm. |
| **URLs** | https://base-ui.com/react/overview/releases, https://ui.shadcn.com/docs/changelog, https://lucide.dev/icons/square-pen, https://lucide.dev/icons/square-kanban, https://lucide.dev/icons/medal, https://dndkit.com |
| **Why** | The kit is shadcn-style source, so no component library replaces it. What it lacks is an accessible primitive layer for focus trapping, dismissal, typeahead and ARIA. Base UI is 1.0-stable, unstyled, and shadcn's changelog lists it as the default since July 2026. All seven design icons exist in Lucide (square-pen, message-circle, file-text, square-kanban, briefcase, medal, settings). `@dnd-kit/react` ships keyboard sensors and multi-container sortable, which a six-lane kanban needs. |
| **Runner-up** | Radix Primitives (`radix-ui` 1.8.1, still published) for primitives. Pragmatic drag and drop (`@atlaskit/pragmatic-drag-and-drop` 4.0.0) for DnD. |
| **Why it lost** | Radix is maintained but shadcn's default moved to Base UI, so new kit components will track Base UI. React Aria has the strongest accessibility but would reshape the kit's styling and is heavy. Pragmatic DnD is headless, so you build the keyboard and screen-reader layer yourself. Legacy `@dnd-kit/core` last shipped 2024-12-05. |
| **Risk** | `@dnd-kit/react` is still 0.x with a `beta` tag. Prototype the cross-lane drag (with keyboard) first, and keep Pragmatic DnD as the swap. `cmdk` last published 2025-03-14. It works, but it is slow-moving. `@tanstack/react-hotkeys` 0.29.1 exists but is beta. |

## 9. Payments

| | |
|---|---|
| **Pick** | Phase 0, now: a waitlist table plus a Resend confirmation email, with no billing code. Phase 1, Pro launch: payOS VietQR bank transfer for prepaid passes (1 month, 3 months, 1 year). Each payment sets `pro_until` on the user, with a renewal-reminder email before it lapses. There is no recurring billing in this phase. Phase 2: add Polar as merchant of record for card and international buyers. Add MoMo auto-debit only if users ask for auto-renew. |
| **Status verified** | Stripe does not list Vietnam as a supported business country (Asia-Pacific: Australia, Hong Kong, Japan, Malaysia, New Zealand, Singapore, Thailand; India and Indonesia are in preview), which I read myself. Polar lists Vietnam as a payout country, with fees of 5% + 50c on Starter, 3.8% + 40c on Pro, and +1.5% on non-US cards. Lemon Squeezy is shutting down 2027-03-31. Paddle is 5% + 50c. payOS has a free tier tied to BIDV that needs only a citizen ID (CCCD). |
| **URLs** | https://stripe.com/global, https://polar.sh/docs/merchant-of-record/supported-countries, https://polar.sh/docs/merchant-of-record/fees, https://www.lemonsqueezy.com/blog/2026-update, https://www.paddle.com/pricing, https://payos.vn |
| **Why** | Students in Vietnam pay by bank-app QR far more readily than by international card (inferred, not measured). VietQR works with any Vietnamese bank app. payOS needs no business licence to start and confirms payments by webhook. Prepaid passes avoid the hard problem, since no local option was verified to support recurring card billing at payOS's simplicity. They also match how students budget. |
| **Runner-up** | Polar as the only provider. |
| **Why it lost** | It is card-only, so most of the target audience can't pay. On a $9 charge, fees take about 6 to 8%. It is still the right second provider for card holders and buyers outside Vietnam, because as merchant of record it handles foreign VAT. |
| **Risk** | Nobody could read payOS's developer docs (the domain didn't resolve), its fee schedule, or VNPay and ZaloPay merchant docs. Verify webhooks and fees before committing. Vietnamese e-invoice (hóa đơn điện tử) duties apply to domestic sales. Secondary sources cite Decree 254/2026/NĐ-CP and Circular 91/2026/TT-BTC from 2026-07-01, but nobody read the primary texts, so confirm with a Vietnamese accountant before the first sale. Stripe Atlas (a US entity) is a possible path to Stripe, but its eligibility page 404'd. |

## 10. Hosting and ops

| | |
|---|---|
| **Pick** | One Docker image (Hono API, built SPA assets, Playwright Chromium, pg-boss worker) on Railway's Singapore region (`asia-southeast1-eqsg3a`). Cloudflare in front for DNS and CDN, which has PoPs in Hanoi and Ho Chi Minh City. Neon Postgres in `aws-ap-southeast-1`. Cloudflare R2 for uploads and exported PDFs. pg-boss for background jobs: long Coach runs, PDF renders, CV extraction, and reminder emails. Sentry for errors, PostHog (EU cloud) for product analytics, session replay and feature flags, and Langfuse cloud for LLM traces. |
| **Status verified** | Railway regions: US West, US East, EU West, Southeast Asia (Singapore), which I read myself. Vercel has `sin1`, and with Fluid compute its max duration is 300 s on Hobby and 800 s on Pro. Cloudflare network page lists Hanoi and Ho Chi Minh City. R2 is $0.015/GB-month with free egress. `pg-boss` 12.40.0 needs Node 22.12+. `@sentry/react` 11.20.0 and `posthog-js` 1.455.4 (npm). Inngest Free gives 50k executions/month, and Pro is $99/month. Trigger.dev runs have no max duration. PostHog hosts in the US or EU only. Langfuse cloud offers US, EU and Japan. |
| **URLs** | https://docs.railway.com/reference/regions, https://vercel.com/docs/functions/configuring-functions/duration, https://vercel.com/docs/regions, https://www.cloudflare.com/network/, https://developers.cloudflare.com/r2/pricing/, https://docs.fly.io/reference/regions, https://www.inngest.com/pricing, https://trigger.dev/pricing, https://posthog.com/pricing, https://langfuse.com/pricing |
| **Why** | Singapore is the nearest major cloud metro to Vietnam. Neon and Railway are both there, so API-to-database hops stay inside one metro. A long-lived container has no function duration cap, so a 5-minute Coach run or a Chromium render just runs. Serving the SPA from the same origin as the API keeps Better Auth cookies first-party and removes CORS. pg-boss reuses Postgres, which means no extra vendor, and jobs commit transactionally with the data they touch. The total vendor count stays small. |
| **Runner-up** | Vercel Pro in `sin1` for the API, with Inngest or Vercel Workflows for long runs and Cloudflare Browser Rendering for PDFs. |
| **Why it lost** | It splits one process into three vendors to work around duration and binary limits that a container doesn't have. Inngest Pro costs $99/month, and a function with N steps bills as N+1 executions. It is the faster path if the team already lives on Vercel, and 800 s covers most chats. Fly.io (`sin`) is an equal alternative to Railway. Pick whichever the team knows. AWS Singapore is the scale-up path. A Hanoi Local Zone was announced 2026-06-19 (search result only), but its service set is too thin to matter here. |
| **Risk** | One region and one container is a single point of failure. Run at least two replicas with SSE drain on deploy, and make Coach runs resumable from Postgres so a restart doesn't lose work. PostHog has no Asia region, so client events take an extra round-trip to Europe (guess: about 200 ms). Proxy it through your domain. Langfuse free-tier limits weren't read. Feature flags go in PostHog because it is already there, with no separate flag vendor. |

## 11. Testing and tooling

| | |
|---|---|
| **Pick** | A single package (no monorepo, no Turborepo) on pnpm 12 and TypeScript 7. Vitest 5 for unit and integration tests, against PGlite for the database. Playwright 1.65 for end-to-end tests and `toHaveScreenshot` at 1440x900 and 1280x800. oxlint 1.x with type-aware rules for linting, and Biome 2.6 for formatting only. CI is GitHub Actions on `ubuntu-latest`, in Playwright's Docker image so screenshot baselines match. A parity script diffs app screenshots against the Brilliant design exports for review. It is not a CI gate. |
| **Version verified** | `vitest` 5.1.2, `@playwright/test` 1.65.1, `oxlint` 1.95.0, `@biomejs/biome` 2.6.9, `typescript` 7.0.2, `pnpm` 12.23.0, `turbo` 2.11.13 (npm). Biome 2.6 announced 2026-10-15. TS 7 (native Go port) announced 2026-06-18. |
| **URLs** | https://vitest.dev/guide/browser/, https://playwright.dev/docs/test-snapshots, https://playwright.dev/docs/ci-intro, https://oxc.rs/docs/guide/usage/linter/type-aware.html, https://biomejs.dev/blog, https://devblogs.microsoft.com/typescript, https://pnpm.io/blog, https://argos-ci.com/docs/playwright |
| **Why** | One app and one API in one image don't need workspace tooling. Shared types flow through Hono RPC within the same package. PGlite makes database tests real Postgres with no Docker. Playwright docs warn that screenshots differ by OS, so baselines come from the CI container. oxlint's type-aware mode covers 60 of 62 typescript-eslint type-aware rules, including floating promises, which matter in async stream code. Its formatter (oxfmt 0.80) is still 0.x, so Biome formats. |
| **Design parity** | Brilliant exports PNGs (its MCP lists PNG and JPEG export). Export each screen at 1440x900 and 1280x800. A script renders the same route with fixture data in Playwright and writes a pixelmatch diff image per screen. Font antialiasing makes exact equality unrealistic, so a human reviews the diffs. CI guards regressions with Playwright's own baselines. |
| **Runner-up** | Argos on top of Playwright for hosted visual review. Biome alone for both lint and format. |
| **Why it lost** | Argos adds a SaaS dependency before there is a review bottleneck, and its free tier wasn't verified. Add it when screenshot review hurts. Biome alone lost because nobody verified type-aware rules on par with oxlint's. |
| **Risk** | TypeScript 7 is five months old, and some tools still bind to the old compiler API. Keep TS 6.x as a fallback if an editor plugin or `oxlint-tsgolint` misbehaves. pnpm 12 is a recent major. bun workspaces were not evaluated. |

## 12. i18n

| | |
|---|---|
| **Pick** | Lingui 6 (`@lingui/core`, `@lingui/react`, `@lingui/vite-plugin`) with ICU messages. English is the source language and Vietnamese the first translation. Formatting uses `Intl` with locale `vi-VN` or `en`, and every date computation uses the timezone `Asia/Ho_Chi_Minh`. Translate the UI only. CV content stays in whatever language the user writes. |
| **Version verified** | `@lingui/core` 6.12.0, `@inlang/paraglide-js` 3.2.2 (3.0.0 on 2026-11-03), `i18next` 27.2.10, `react-i18next` 18.0.3, `use-intl` 4.15.1 (npm). Temporal per caniuse: Chrome and Edge 144+, Firefox 139+, Safari 27.3+, about 72% global usage. |
| **URLs** | https://lingui.dev/introduction, https://paraglidejs.com, https://caniuse.com/temporal |
| **Why** | Macros keep the English string in the source (`t\`Add job\``), which `opencv lint` and the copy rules can still read. Extraction produces catalogs a translator can edit. English needs ICU plurals ("1 job" vs "3 jobs"). Vietnamese has only the `other` plural category, so its messages stay simple. The compiled runtime is about 2 kB. |
| **Vietnamese formats** | Measured on Node 22.17.1 with `vi-VN`: short date `29/11/26`, long date `Chủ Nhật, 29 tháng 11, 2026`, number `1.234.567,89`, currency `15.000.000 ₫` (no decimals), percent `38%`. `Intl.RelativeTimeFormat('vi', {numeric: 'auto'})` gives `Ngày mai` for tomorrow, and the weekday formatter gives `Thứ Hai` for Monday. Use relative time for deadline countdowns ("in 3 days"). Use an absolute weekday for "resets Monday", computed in `Asia/Ho_Chi_Minh` (UTC+7, no DST). Use `Date` and `Intl` now and adopt Temporal later, since about 28% of browsers still lack it. |
| **Runner-up** | Paraglide JS 3. It compiles messages to tree-shakable typed functions, and its runtime size is excellent. |
| **Why it lost** | v3.0.0 shipped four weeks ago, and its site still documents v2 with no v3 migration notes found. Revisit it once v3 docs land. i18next lost because key-based strings (`apply.addJob`) hide the copy from the kit's copy linter and add a heavier runtime. |
| **Risk** | Vietnamese strings run about 20 to 40% longer than English (guess), and the 1280x800 narrow layout will clip first. Run the `break-ui` worst-case pass on the Vietnamese locale. Do Coach's language choice in the prompt (reply in the user's language). It does not need i18n tooling. |

---

## The three riskiest decisions

1. **Building Paper on MIT Tiptap with a single A4 sheet and in-house suggestion marks, instead of paid Tiptap Pages and Tracked Changes.** This saves at least $149 to $179 a month plus two add-ons priced by sales, and it avoids a beta extension. In exchange you own the suggestion-mark logic, the per-change undo, and Vietnamese IME correctness. Telex and VNI input through Unikey or EVKey has broken other contenteditable apps. If it breaks here, Paper is unusable for the core audience. **Spike first:** a Tiptap sheet with the CV schema, a Coach change set applied as suggestion marks with accept, reject and undo, typed in Vietnamese with Unikey, EVKey and macOS Telex on Windows Chrome and Edge and on macOS Safari and Chrome. If IME fails and can't be fixed, compare Lexical's composition handling before you write anything else.
2. **Making server Chromium the single layout authority for "fits one page" and PDF.** This is the only way the promise is exactly true, but the user's browser is not that Chromium. Safari and Firefox can wrap a line differently, so the client hint can disagree with the server's verdict near the boundary. It also puts a browser pool inside the API container, with its memory, cold start and concurrency cost. **Spike first:** render the same 1-page Vietnamese CV in Safari, Firefox and Chrome against Playwright's `page.pdf()`. Measure the height delta. Set the tolerance band from that number instead of guessing.
3. **Tiering Coach models by plan (Free on Haiku 5.5, Light on Sonnet 5.5, Max on Opus 5.5) with a weekly dollar quota.** The cost table is arithmetic on assumed usage. It leaves out thinking tokens, PDFs and Vietnamese tokenization. Nobody has measured Haiku 5.5's quality at structured CV edits in Vietnamese. If Haiku 5.5 makes bad edits, Free users get a bad first impression. If Sonnet 5.5 costs twice the estimate, Pro margins at $9 thin out. **Spike first:** a 20-case eval of Vietnamese and English CVs run on all three models. Log `usage` per call and compute cost per completed task and pass rate. Then set the Free model and the quota from those measured numbers.

Close behind are payOS and prepaid passes (unverified API docs and fees, and e-invoice law), Neon's ownership churn, and `@dnd-kit/react` still on 0.x.
