# opencv architecture

This page explains how the rebuilt opencv is put together and why. It covers the system shape, the code layout, the two ways user data is written, and the design of the site, logging in, Apply, Paper and Coach. The packages are listed in [01-tech-stack.md](01-tech-stack.md). The order of work is in [03-build-plan.md](03-build-plan.md).

The product is the one drawn on the Brilliant canvas `main.bl`: 71 boards, W1.1 to W6.9, at 1440x900 with one 1280x800 variant. `research/design-spec.md` lists every board, every string and every token. Board ids such as W5.13 below point into that file. The public site keeps the old landing pages from `archive/v1`, described in `research/landing-report.md`.

This design was checked on 2026-11-29 by three independent type sketches that compile under TypeScript 7.0.2 strict mode (`research/arena/candidate-1` to `candidate-3`). Candidate 1 is the base. "Where this design came from" at the end records what was taken from each candidate.

## The rules that shape everything

1. **Two write paths, and nothing else writes user data.** Rows (jobs, steps, interviews, Paper titles, settings, the waitlist) change only through the command dispatcher. Paper document text changes only through the Paper step log. Typing never goes through the dispatcher, because per-keystroke receipts would mean about three rows a second for every typing user and would duplicate the step log. The old app had one registry and still let Paper writes bypass it. Here each path is named and owns its own tables.
2. **Receipts are computed, never declared.** A command's pure function returns the new rows. The dispatcher diffs old against new and stores the difference as the receipt. One generic undo then covers edits, creates and batches.
3. **Declare each list once.** Stages, close reasons, commands, plans, block types, public pages and app URL prefixes each have one list in code. The Postgres enum, UI labels, the Coach tool catalog, the sitemap and the Hono routes are generated from those lists.
4. **Every automatic write is safe to repeat.** A Coach tool call, the quiet sweep, a retried request and a resumed Coach run all carry ids derived from what caused them. Running any of them twice changes nothing the second time.
5. **Validate at the edges and trust inside.** zod parses at HTTP, at tool calls, at imports and at fetched pages. Inside, the code passes branded types. Business rules are pure functions in `domain/` that the server and the browser both run.
6. **Build what the boards draw.** No live multi-page pagination, no columns, no Word fidelity, no outside-agent OAuth server, no offline write queue and no sync engine.

## System shape

```mermaid
flowchart LR
  subgraph Browser
    SITE["Kept landing<br/>prerendered HTML"]
    SPA["App SPA<br/>TanStack Router + Query<br/>ProseMirror editor"]
  end
  subgraph Railway Singapore, one image, two replicas
    HTTP["Hono on opencv.me<br/>site routes, /api, SSE, SPA shell"]
    DISP["dispatch<br/>rows + receipts"]
    LOG["Paper step log<br/>document text"]
    PULSE["pulse<br/>pg_notify + LISTEN"]
    WORK["worker<br/>Coach runs, fit, PDF, import, mail"]
    CHROME["Chromium pool"]
  end
  PG[("Neon Postgres 17")]
  R2[("R2")]
  CLAUDE["Anthropic API"]
  SITE -- "same origin" --> HTTP
  SPA -- "cookie session" --> HTTP
  HTTP --> DISP --> PG
  HTTP --> LOG --> PG
  WORK --> DISP
  WORK --> LOG
  WORK --> CLAUDE
  WORK --> CHROME
  DISP --> PULSE
  LOG --> PULSE
  PULSE --> HTTP
  HTTP --> R2
```

- **One origin, `https://opencv.me`.** The site, the app and the API share it, so the Better Auth cookie is first-party and no CORS exists. `app.opencv.me` and `www.opencv.me` answer with a 301 to the same path on `opencv.me`.
- **Two replicas.** Each runs the HTTP server and the worker. The worker uses pg-boss, which delivers each job at least once, so every job handler is written to be safe to repeat (rule 4).
- **Pulse.** A write that other screens must see sends `pg_notify` inside its transaction. Each replica listens and forwards the notice to its open SSE streams. This is how a Coach move reaches an open board, how Coach edits reach an open Paper, and how a run's events reach a browser connected to the other replica. A lost notice costs only latency, because every stream re-reads on reconnect and on a 15-second tick.

## Code layout

```
src/
  domain/              pure TypeScript and zod, runs in the browser and the server
    ids.ts             branded ids, deriveCommandId, id sources derived from a command id
    time.ts            LocalDate, Instant, Zone, Clock, weekOf; the only place a Date is built
    text.ts            NFC check, search folding (đ to d, strip marks, NBSP to space)
    result.ts          Result and the one list of refusal codes
    routes.ts          APP_PREFIXES, LEGACY_REDIRECTS, startPath; who owns which URL
    registry.ts        ALL_COMMANDS, the one command list
    change/            defineAggregate, defineCommand, diffRow, Receipt, planUndo
    apply/             STAGES, CLOSED_REASONS, Job, StageEntry, reduceMove, sweep selection, stamps, order, decideSnapshot
    paper/             block tables, CoachOp, changes, kept view, FitVerdict, FitHint
    coach/             RunStatus, RunEvent, foldRun, PLANS, PRICES, weekly limit
  server/
    app.ts             composition root: /health, /api/*, then the site routes
    site.ts            host and legacy redirects, the `/` decision, prerendered pages, SPA shell, real 404
    pulse.ts           pg_notify inside the writer's transaction, one LISTEN per replica
    db/                Drizzle schema split per module, withUserTx
    registry/          dispatch, undoReceipt, undoRun, repositories
    apply/             board read, quiet sweep, job capture
    paper/             step log, Coach ops, Keep and Undo of changes, print HTML, fit verdict, DOCX, import
    coach/             tools, run loop, ledger, fake runtime, prompts
  web/                 the app SPA
    lib/commands.ts    the browser's only row writer, typed from ALL_COMMANDS
    routes/            TanStack Router file routes
    shell/ ui/ features/ i18n/
  site/                the public site with the kept landing pages: its own Vite entry, prerendered at build time
    pages.ts           PUBLIC_PAGES, the one list of public pages
    claims.ts          every factual claim in the copy, with a verdict
    prerender.ts       HTML per page, 404.html, sitemap.xml, robots.txt
    kept/              landing, pricing, about, help, stories and blog, ported from archive/v1
tests/
  e2e/  parity/
docs/rebuild/
```

Three import rules are enforced by CI:

- `domain/` imports nothing from `server/`, `web/` or `site/`. A script compiles `domain/` alone, so a server import fails the build.
- `site/` imports nothing from `web/`. It may import `domain/apply` and `domain/coach` to read `STAGES` and `PLANS`.
- No file imports past a module's public entry. This is enforced with oxlint `no-restricted-imports`.

## Domain model

### Tables and their only writer

| Table                                                                                | Only writer                                        | Notes                                                                                                                                         |
| ------------------------------------------------------------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`, `session`, `verification`, `account`                                         | Better Auth                                        | `user` gains `time_zone`, `start_page`, `plan`, `notify_email`, `notify_browser`                                                              |
| `user_clock`                                                                         | `withUserTx`                                       | one row per user, holds `board_version`, `last_swept_on` and the time zone the weekly limit uses. Locking it serializes one user's row writes |
| `jobs`, `job_steps`, `job_interviews`                                                | `dispatch`                                         | CHECK constraints tie stage to its facts. `number` is assigned by the server per user                                                         |
| `papers` title, kind and deletion columns                                            | `dispatch`                                         |                                                                                                                                               |
| `papers.doc`, `papers.version`, `paper_steps`, `paper_ops`                           | the step log                                       | steps are kept 30 days after a snapshot                                                                                                       |
| `paper_snapshots`                                                                    | `dispatch` (a sent CV) and the step log (periodic) | a sent CV snapshot is never purged while a job points to it                                                                                   |
| `receipts`                                                                           | `dispatch`, in the same transaction as the change  | Apply field changes and handles to Coach changes on papers                                                                                    |
| `coach_chats`, `coach_messages`, `coach_runs`, `coach_run_events`, `coach_proposals` | the Coach run loop and tools                       |                                                                                                                                               |
| `usage_ledger`                                                                       | `recordModelCall`                                  | one row per model call, with `purpose` (`coach`, `capture`, `import`)                                                                         |
| `files`, `favorites`, `waitlist`                                                     | `dispatch`                                         | a favorite is a paper or a job, nothing else                                                                                                  |

### Lists declared once

```ts
// domain/apply/stages.ts
export const STAGES = [
  { id: "not_now", tone: "neutral", quietTracked: false, datedBy: null, seed: [] },
  {
    id: "maybe",
    tone: "purple",
    quietTracked: true,
    datedBy: "deadline",
    seed: ["save_post", "tailor_cv", "send_application", "follow_up"],
  },
  { id: "applied", tone: "blue", quietTracked: true, datedBy: "follow_up", seed: [] },
  {
    id: "interview",
    tone: "teal",
    quietTracked: false,
    datedBy: "next_round",
    seed: ["research_company", "practise_questions"],
  },
  {
    id: "offer",
    tone: "green",
    quietTracked: false,
    datedBy: "reply_by",
    seed: ["read_offer", "ask_start_date", "reply"],
  },
  { id: "closed", tone: "neutral", quietTracked: false, datedBy: null, seed: [] },
] as const
```

- Labels are not in this file. `web/i18n` holds `Record<StageId, MessageDescriptor>` and the same for step template keys, so the compiler forces every stage to have a label and Lingui can translate it.
- Seeded steps are stored as template keys, not English text, so OC-17 can translate them. A step the person types is stored as text.
- The board order, the Move to rail, the drag targets, the Postgres enum, the Coach's `job_move` schema and the stage tone all come from this array. A lint rule fails on any stage literal outside `domain/apply`.

## The row write path

### A command

```ts
export const jobMove = defineCommand({
  name: "job.move",
  aggregate: jobAggregate, // a job with its steps and interviews
  input: z.object({ jobId: JobId, entry: StageEntry }),
  locate: (input) => [input.jobId],
  coach: {
    describe: "Move a job to another stage.",
    policy: (i) => (i.entry.to === "applied" || i.entry.to === "closed" ? "confirm" : "auto"),
  },
  run: (slice, input, ctx) => reduceMove(slice, input.entry, ctx), // pure, in domain/
})
```

- `input` is the zod contract. The Coach tool schema is generated from it.
- `run` is pure. It receives a `Slice`, the located rows by id, and returns the next rows plus any effects. Effects are things like "freeze this Paper as the sent CV". New ids come from an id source derived from the command id, so the browser's optimistic run and the server's run create the same ids.
- The command id, the actor and any version preconditions (`expect`) travel in an envelope, never in `input`. So the generated tool schema never asks the model for an id.

### Dispatch

`dispatch(tx, name, envelope, actor)` runs inside `withUserTx(userId)`:

1. Lock the user's `user_clock` row. Every row write by one user queues here, so there is one clock and no deadlock ordering.
2. Look up the command id in `receipts` inside the lock. A replay returns the stored response. The same id with a different input refuses with `idempotency_mismatch`.
3. Load the located aggregates. Check `expect` versions when the envelope carries them.
4. Run the pure `run` function. Write the new rows and run the effects.
5. Diff old against new per aggregate. Child rows are diffed by their own id, so a path looks like `steps[st_9x].done`. Volatile columns (`version`, `updated_at`, `last_activity_at`) are left out of the diff. Without that, every write would also touch them, and undo would refuse in exactly the case it exists for.
6. Write the receipt with the diff, the actor, the run id when the Coach made the change, and the effects. Bump `board_version`. Send the pulse.
7. Commit and return `{ result, receiptId, board: { version, prev, cards } }`.

### Undo

`planUndo(receipt, current)` is pure:

- An updated path is restored only if every path in the receipt still reads its `after` value.
- A created row is retired (soft-deleted) only if nobody touched it since.
- If anything differs, undo refuses with `changed_since` and the sentence "This job changed since. Undo skipped."

Undo writes a new receipt, so redo is the undo of an undo. Adding a note after a move does not block undoing the move. A second move does, which is the exact case of old issue #956.

One function covers the W5.13 toast Undo, the `Z` shortcut for the person's last receipt, and the Apply half of a Coach run's "Undo changes". Undoing a create is a retire, not a delete. That is how undoing a Coach run that duplicated a Paper removes the copy, while the Coach still has no delete tool.

### Refusal codes

`domain/result.ts` holds the one list: `not_found`, `forbidden`, `out_of_date`, `changed_since`, `idempotency_mismatch`, `duplicate`, `limit_reached`, `composing_hold`, `schema`, `not_nfc`. The UI turns each into one sentence.

## The site and the kept landing pages

The old landing (`research/landing-report.md`) is kept as its own prerendered build in `src/site/`, served by Hono on the same origin as the app.

### Who answers which URL

`server/site.ts` decides in this order:

| Request                                 | Answer                                                             |
| --------------------------------------- | ------------------------------------------------------------------ |
| Host `app.opencv.me` or `www.opencv.me` | 301 to the same path and query on `opencv.me`                      |
| `/health`, `/api/*`                     | the API                                                            |
| `/` without a session cookie            | the prerendered landing, `Cache-Control: public, s-maxage=300`     |
| `/` with a valid session                | 302 to the person's start page, `Cache-Control: private, no-store` |
| `/` with an invalid cookie              | the landing, and the cookie is cleared                             |
| `/sign-in`, `/sign-up`, `/signin`       | 301 to `/login`, query kept                                        |
| `/login` with a valid session           | 302 to the start page                                              |
| A path in `PUBLIC_PAGES`                | its prerendered HTML                                               |
| `sitemap.xml`, `robots.txt`             | generated from `PUBLIC_PAGES`                                      |
| A path under `APP_PREFIXES`             | the SPA shell, `X-Robots-Tag: noindex`                             |
| Anything else                           | `404.html` with status 404                                         |

- The session check on `/` is bounded at 150 ms and falls back to the landing.
- A Cloudflare cache rule bypasses the cache when a session cookie is present, so a redirect is never cached for everyone.
- `?next=` on `/login` accepts only same-origin app paths, so logging in is not an open redirect.
- `APP_PREFIXES` and `PUBLIC_PAGES` are lists in `domain/routes.ts` and `site/pages.ts`. A type check proves no public page starts with an app prefix.

### What is kept and what changes

The pages kept are `/`, `/pricing`, `/about`, `/help`, `/stories`, `/blog` and the 7 posts. New pages are `/terms` and `/privacy`, because W1.1's footer links to them and old issue #652 says they never existed. A new `404` page also ships.

Kept as is:

- The visual design, layout, CSS and the landing's own tokens, scoped under `.site` so the app's tokens do not leak in or out.
- The blog posts and the help structure.

Changed so the site describes the product that ships:

- **CTAs.** Every CTA is a typed `cta("log-in")` or `cta("waitlist")`, rendered to `/login` or the W6.7 waitlist. `Link` from the router becomes plain `<a>` in 8 files.
- **Stage names, plan names, prices and limits** are rendered from `STAGES` and `PLANS`, so copy cannot say "Saved" or "Light and Max" again.
- **Every other factual claim** is listed in `site/claims.ts` with a verdict: `keep`, `rewrite`, `remove` or `unreviewed`. The build fails while any claim is `unreviewed`, and it fails on retired words (Inbox, Pitch, Proof, Saved as a stage, daily caps, "billed monthly in USD").
- **Removed:** the logo strip (an unverifiable claim using other companies' trademarks), the unused `pitch-page.tsx` and `proof-page.tsx` figures, and the 12 unused logo images.
- **Stories.** The 7 customer stories are `unreviewed` until the owner confirms each person is real and agreed to be shown. Until then they are withheld.
- **Product figures.** The animated figures in `figures/oc` and `figures/phone` draw the old product: Inbox, the Saved stage and an Approve button. v1 replaces them with static WebP exports of the matching Brilliant boards (W5.3, W4.1, W2.8). Animated figures can return later, built on the new app's real components with fixture data.

Prerender fixes:

- `use-landing-fonts.ts` must not read `document.fonts` during render.
- Figures mount on the client only.
- Inline `style` attributes become classes, so the site's CSP needs no `unsafe-inline`.

SEO:

- `PUBLIC_PAGES` drives the HTML, title, description, canonical, og and twitter tags, JSON-LD (`Organization`, `WebSite`, `Article` for posts), `sitemap.xml` and `robots.txt`.
- `robots.txt` disallows `/api/`, `/dev/` and the app prefixes.

Language: the site ships in English in v1. It is exempt from the app's "all copy through Lingui" rule, and a Vietnamese site is a later step.

### Production cutover

Production `opencv.me` serves `archive/v1` today, with real accounts, CVs and jobs behind it. Moving DNS is irreversible for users, so it is an operator step with its own PR (OC-19) and these defaults:

- Export the old database and count users, Papers and jobs before deciding.
- Default: migrate accounts by email, jobs with a stage map (`saved` to `maybe`, `applied`, `interview`, `offer`, `closed` unchanged) and Papers through a converter from the old flat ProseMirror schema. Anything the converter cannot place becomes a plain paragraph.
- Keep `archive/v1` read-only at `old.opencv.me` for 30 days, so anyone can download their old data.
- Add the new Google OAuth redirect URI on `opencv.me`, and keep the old one until `app.opencv.me` only redirects.
- Rollback means pointing DNS back to the old Caddy service, which stays up until the 30 days end.

## Logging in and sessions

The flow is W1.1 to W1.7. Email goes to a code, the code goes to a name screen on the first log-in, and then a welcome screen. Google is the other path.

- Better Auth `emailOTP` issues 6-digit codes that live 300 seconds and allow 3 attempts. Each code is bound to the browser that asked for it through a signed, short-lived cookie, so a stranger cannot burn a victim's guesses (old #1411).
- Sends are limited to 3 per 60 seconds per address (old #1401). The per-IP limit is 60 per hour, high enough for a class of students signing up behind one campus or carrier NAT.
- The resend countdown on W1.3 reads the server's next-allowed time. The client never guesses it.
- Logging in with Google links to an existing account when the verified email matches. W1.6 asks for a name only when Google gave none. Preview builds use a mock OIDC provider, because Google allows no wildcard redirect URIs. Staging and production use real Google.
- W1.7's checklist creates the user's defaults idempotently: preferences with `Asia/Ho_Chi_Minh`, the `user_clock` row and the free plan. Any request that finds them missing creates them, so a timed-out W1.7 leaves nothing broken.
- A 401 anywhere opens W6.6 over the current screen. Unsent Paper steps stay in IndexedDB, so "Your work is saved" is true.

## Apply

`research/apply-research.md` holds the full research. This section is the design.

### Model

A job has a stage and stage facts. Moves between any two stages are allowed, because people mis-drop, recruiters skip steps and offers get rescinded. Each stage defines what entering it needs and what it does.

```ts
type StageEntry =
  | { to: "not_now" } // "quiet" is derived from the System actor, not sent
  | { to: "maybe" }
  | { to: "applied"; application: "keep" | { appliedOn: LocalDate; sentPaperId: PaperId | null } }
  | { to: "interview" }
  | { to: "offer" }
  | { to: "closed"; reason: ClosedReason | null }
```

| Stage                | UI on entry                                                               | Effect                                                         |
| -------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Not now              | none                                                                      | `not_now_since = today`, with `why` set from the actor         |
| Maybe?               | none                                                                      | default for new jobs                                           |
| Applied, first time  | W5.18 dialog. The card waits in Applied as pending, and Cancel returns it | freezes the sent Paper as a snapshot, marks the Send step done |
| Applied, moving back | none                                                                      | `application: "keep"` keeps the existing application           |
| Interview            | inline "Add time" on the card                                             | seeds Interview steps once                                     |
| Offer                | inline "Add reply-by date"                                                | seeds Offer steps once                                         |
| Closed               | W5.13 toast with Undo, reason chip on the card                            | `closed_on = today`                                            |

The follow-up date is the application day plus 7 days, unless the person sets another date. It drives "Follow up today" (W5.7) and the Applied column's order, and it matches the "Follow up a week later" step.

Deadlines are calendar dates (`LocalDate`), never instants. "Closes in 3 days" is `daysBetween(todayIn(zone), deadline)`. Only `domain/time.ts` turns a `LocalDate` into a `Date`.

### Order inside a column

There is no stored position in v1. Each column sorts by what needs the person next. The earliest dated item comes first (deadline, follow-up due, next interview, reply-by date), then last activity, then job number. The boards draw only a whole-column drop target (W5.6), and their card order reads as urgency order. Fractional keys with `COLLATE "C"` are the ready spec if testers try to reorder within a column (`apply-research.md` section 3.3).

### Client state and the snap-back rule

One query loads the board as `{ version, cards }`. Commands run in one TanStack mutation scope, in order. Each one updates the cache optimistically with the same pure `run` the server uses. Each acknowledgement carries `{ version, prev, cards }`.

`decideSnapshot(state, snapshot)` is pure and shared with the G2c test harness:

- The client keeps a floor: the highest board version it has applied, from an acknowledgement or a snapshot. A snapshot from a refetch, a window focus or a pulse is applied only if its version is at least the floor and no command is pending, and applying it raises the floor. Otherwise it is dropped and refetched after the queue drains. G2c showed why: with a floor that only acknowledgements raise, two refetches that cross in flight moved a card back in 103 of 1,000 sequences.
- If an acknowledgement's `prev` is not the version the client last knew, another writer slipped in between, for example the Coach. The client refetches when idle.

A pending Applied move is a draft overlay until the W5.18 dialog confirms. Other devices and the Coach reach the board through the pulse, not a BroadcastChannel.

### Drag and the keyboard path

- **Pointer.** Pragmatic drag and drop. Expanded columns and the collapsed 44 px pills are both drop targets, and a pill turns solid in its stage tone while hovered (W5.6). The browser's native drag preview is used. Auto-scroll is on, and a short flash marks where the card landed.
- **Keyboard and screen readers.** The card menu's Move to submenu (W5.8), the detail page's Move to rail (W5.4), and the `S` shortcut on a focused card. Each one sends one command, so no keyboard drag state exists to lose under latency. A live region announces "Marketing intern moved to Applied."
- **Touch.** The Move to sheet is the primary gesture.

### The quiet sweep

`sweepQuiet(userId, today)` runs in its own transaction at most once per local day per user, from board load, from the Coach's `read_board` tool and from a daily pg-boss job.

- Each Maybe? or Applied job with 30 or more quiet days moves to Not now as a normal `job.move` by the System actor.
- Its command id is derived from the job id and the date its quiet period started, so two replicas sweeping at once write once.
- The board read itself never writes. W5.19's banner lists sweep receipts the person has not seen, using a `seen_at` on the receipt.

### Job capture

The add form (W5.2) takes a link or pasted text.

1. Build the canonical key. Strip tracking parameters, normalize the host, and use the site's job id when the URL pattern is known. A duplicate returns the existing card and its stage (W5.10) before any fetch.
2. Run a guarded fetch: blocked private IPs, an 8-second timeout, a 512 KB cap and 4 redirects. These are the old app's SSRF limits, which held.
3. Read schema.org `JobPosting` JSON-LD if the page has it.
4. Otherwise send the cleaned text to Claude Haiku 5.5 with a strict schema that must quote its evidence for each field. A deadline not literally in the source stays empty. The call is recorded in the usage ledger with `purpose: "capture"`.
5. If the role is missing, the form stays open with "Add the role to save this job." (W5.11).

TopCV and ITviec returned Cloudflare challenges and VietnamWorks returned an empty client-rendered page on 2026-11-29 (`apply-research.md` section 7.1). So when the fetch fails, "Paste the job text" opens in place as a primary path.

## Paper

`research/editor-research.md` holds the full research. This section is the design.

### Document model

```
doc             := block+                                attrs: design
block           := paragraph | list
list            := listItem+                             style: bullet | numbered | check, numbering
listItem        := paragraph                             checked?
paragraph       := inline*                               style: normal | title | subtitle | h1 | h2 | h3, align
marks           := bold italic underline strike link color highlight font size
```

- **A Paper is free text, as in Word or Google Docs.** A CV and a Letter share one schema. A CV's parts are paragraph styles, not fields: the name is `title`, the contact line `subtitle`, a section title `h1`, and a role or school line `h3`, with its date after an en space in gray. A person can write any line anywhere, paste keeps its lines, and a delete can cross any part. The kind changes only the blank page and its placeholders. Templates style each paragraph style, and the Word export maps them to Title, Subtitle and Heading 1 to 3. The owner set this on 2026-12-04, after a prototype where the free canvas passed 10 of 11 free-writing cases and a loosened form passed 5 (trail.md).
- Ids come in two kinds that never overlap. **Text block ids** name paragraphs. **Container ids** name lists and list items. A Coach op that edits text takes a text block id. A move or a delete takes a container id or a paragraph outside a list item.
- One plugin assigns ids on creation, split and paste. The server assigns ids for Coach inserts.
- **Design lives in the document.** Template, font, base size, density and margins are attributes on `doc`, changed by a ProseMirror attribute step. A template switch and "Fit to one page" are therefore one Ctrl+Z, sync to other tabs, and bump the document version.
- Placeholder text such as "Your name" (W4.2) is a decoration, never document text.
- **NFC.** Text is normalized to NFC on paste, import and Coach output. The step log refuses a client step whose inserted text is not NFC (`not_nfc`), so the client normalizes before it sends. The server never rewrites a step, because a rewritten step would desync every open tab. NBSP is folded to a space in search only.

### Editing surface

One ProseMirror contenteditable sits on one 794x1123 px sheet with 72/88 px padding (W4.1). The zoom select scales the sheet with CSS. There is no live pagination. The bottom margin line turns red with "N lines over" when content passes it.

### Vietnamese input rules

There are two input models:

- macOS, Windows 11, iOS and Android keyboards compose each word as a live composition.
- Unikey, EVKey and OpenKey never open a composition. They send fake Backspaces and then the replacement characters.

The editor follows four rules (`editor-research.md` section 6):

1. Never write the DOM, the selection or a value while a composition is live, or within one frame of a Backspace. Coach steps, autosave rebuilds, spell marks and placeholders wait. The hold covers all incoming steps, not one block, because collab steps must apply in order.
2. Never `preventDefault` Backspace. Input rules such as "- " becoming a bullet run only at word boundaries.
3. Normalize to NFC at the boundaries only.
4. Set `lang="vi"` and `spellcheck` on the editable, so Chrome's built-in `vi-VN` dictionary works. No GPL dictionary ships in our bundle.

### Sync

- `papers.doc` and `papers.version` hold the document. `paper_steps` holds the log.
- The browser sends unconfirmed steps every 300 to 500 ms with `(clientId, seq)`. The server applies each step to the stored document inside the append transaction.
- A step that does not apply is refused. So is a client step that adds a change mark, since only the server writes those.
- A replayed `(clientId, seq)` is a no-op. An append is all-or-nothing.
- Results are `accepted`, `behind` (pull and rebase), `gap` or `refused`. `gap` means the client is older than the retained steps. The server then saves the client's text as a recovery snapshot that Version history shows, and the tab reloads.
- Steps are kept for 30 days after a snapshot, so a tab that was offline for days can still rebase.
- Unconfirmed steps also wait in IndexedDB, so a crash or a 401 loses no typing.
- Snapshots every 50 steps or 5 minutes feed Version history (W4.4).

### Coach changes

```ts
type CoachOp =
  | { op: "replace_text"; blockId: TextBlockId; expect: string; replace: string }
  | { op: "insert_block"; after: ContainerId; block: NewBlock } // NewBlock is flat: kind, style, text. Never recursive
  | { op: "delete_block"; target: ContainerId; expect: string }
  | { op: "move_block"; target: ContainerId; after: ContainerId }
```

- **`expect`** must equal the block's text in the kept view, which is the text `read_paper` showed the model. Otherwise the op returns `out_of_date` with the current text, and the model re-reads.
- **Text changes** show as two inline marks tagged `{ changeId, runId }`. A `deletion` mark covers the removed words, and an `insertion` mark covers the new words. That is W4.1's struck "three" beside the underlined "3". The server diffs at word level.
- **Block changes.** An inserted, deleted or moved block carries a `suggest` attribute on the block itself, because inline marks cannot wrap a block boundary.
- **One pending change per text block.** A second op from the same run replaces the first. An op from another run refuses until the first is kept or undone, so undos never nest.
- **Server-only resolution.** Keep and Undo always run on the server, whether the Paper is open in a tab or not. "Undo changes" on `/coach` (W2.8) works with the Paper closed, and the result reaches open tabs as steps.
- **Receipts.** Each Coach op writes a receipt holding a handle, `{ paperId, changeId, status }`, not before and after values, since positions move. Undo of a handle reverts its marks if the change is still pending. A kept change reports `already_resolved`.
- **Mixed runs.** Because Paper handles and Apply field changes share the `receipts` table, a Coach run's "Undo changes" undoes every receipt of the run, newest first, in one transaction.
- **History.** Coach steps arrive with `addToHistory: false`, so Ctrl+Z covers only the person's own steps.
- **Which version is used where.** The page view, the fit verdict, PDF, DOCX and the "CV you sent" snapshot all use the kept view. The client fit hint measures a hidden kept copy, not the live DOM with its struck words.
- **Default policy.** A change stays pending until the person keeps or undoes it, and Download warns while any change is pending.

### Fit, export and import

- **Print HTML.** The worker builds the print HTML itself with `printDocument(keptDoc, design)` and loads it with `page.setContent`. No SPA route exists for it, so headless Chromium needs no session. The template CSS and WOFF2 fonts are the same files the editor loads, in whole pixels only.
- **FitHint** is the client's measurement. On each transaction, throttled to an animation frame and skipped while composing, it shows "Fits", "Almost full" (within one line) or "N lines over".
- **FitVerdict** is the server's, keyed by `(paperId, version)`. A debounced save requests one. Requests for the same Paper coalesce into one pg-boss singleton job. A verdict for an older version is labelled stale, and the Coach's `check_fit` waits for a verdict at or after its own edit.
- **Fit to one page** steps density, then margins, then size, as one attribute step.
- **PDF.** `page.pdf({ preferCSSPageSize: true, tagged: true })`. Bullets are real "•" characters, because CSS list markers did not reach the PDF text layer in the measurement.
- **DOCX** is built with `docx` from the JSON, with dates on a right tab stop.
- **Import.** `unpdf` or `mammoth` extracts the text, Claude structured output maps it into the schema, and a review screen lists unplaced lines. The import call is recorded with `purpose: "import"`.

## Coach

### A run

`RunStatus` is `queued`, `running`, `awaiting`, `done`, `failed`, `cancelled` or `limit_reached`. One function handles every transition, and a terminal status ignores every later signal, so a repeated `finish` after a restart does nothing. Each user has at most one run that is not finished. A message typed while the Coach works (W2.5) is queued on the same chat.

1. `POST /api/coach/chats/:id/messages` checks the weekly limit first. A person over the limit gets `{ kind: "limit_reached", resetsAt }` and no run is created. Otherwise it stores the message, creates the run with a per-run cost ceiling, and starts it in-process at once. pg-boss holds a recovery job, because polling alone would miss the 1.5-second first-event budget.
2. The run holds a lease in `coach_runs`. A worker that finds an expired lease resumes the run.
3. Each model call is a turn. Each event carries a gapless `seq` and its `turn` number. A resumed run first writes `turn_reset` for the unfinished turn, and `foldRun` drops that turn's partial events, so the browser shows no duplicates.
4. Tool calls run through the same dispatch and step log as everything else, with the command id derived from `(runId, toolUseId)`. A tool call retried after a crash is a replay.
5. A question (W2.9) or a `confirm` proposal moves the run to `awaiting` and ends the worker's job. The answer or the decision enqueues the continuation, so no worker sleeps waiting for a person.
6. `GET /api/coach/runs/:id/events` is an SSE stream. It replays stored events after `Last-Event-ID` (the `seq`), then tails new ones through the pulse.
7. Stop (W4.11) sets a cancel flag that the loop checks between model calls and tool calls.

Text deltas are combined into one stored event per 200 ms, not one row per token.

### Events

```ts
type RunEvent =
  | {
      t: "run_step"
      id: string
      label: string
      detail?: string
      status: "active" | "done" | "pending"
    } // W2.5
  | { t: "text"; delta: string }
  | { t: "artifact"; paperId: PaperId; changes: number; fits: boolean | null } // W2.8
  | { t: "question"; prompt: string; options: QuestionOption[]; allowOther: boolean } // W2.9
  | { t: "proposal"; proposalId: ProposalId; summary: string } // confirm policy
  | { t: "turn_reset"; turn: number }
  | { t: "usage"; costMicros: number }
  | { t: "done"; workedMs: number }
  | { t: "error"; message: string }
// every event is stored as { runId, seq, turn, event }
```

### Tools

The catalog is built at boot from three sources:

- `ALL_COMMANDS` with a `coach` policy other than `never`;
- the Paper ops above;
- read tools: `read_paper`, `read_board`, `read_job`, `read_attachment`, `capture_job_post`, `check_fit` and `ask_question`.

`strictSchema` makes every write tool legal for Claude strict tool use. Read tools are sent without `strict`, and zod validates them on arrival, because gate G3 measured that the API refuses more than 15 strict tools in one request ("compiled grammar is too large"). A boot check fails when the strict tool count exceeds 15:

- **Names.** Dots become underscores, so `job.move` becomes `job_move`.
- **Unions.** zod 4.6.7 emits `oneOf` for a discriminated union, which strict mode does not support, so it is rewritten to `anyOf`.
- **Refused at boot.** Recursive schemas and objects without `additionalProperties: false` fail the boot.
- **Stripped.** Length and numeric limits are not supported in strict mode, so they are stripped from the schema and checked by zod when the call arrives.
- **Choice.** Tools use `tool_choice: auto`, because Sonnet 5.5 and Opus 5.5 reject a forced tool choice.

Policies:

- `auto` runs the command at once.
- `confirm` writes a `coach_proposals` row with the versions of the rows involved. The browser gets only the proposal id and a summary. Approve dispatches the stored input with those versions as `expect`, so a stale proposal refuses `out_of_date`. Deny closes it.
- `never` produces no tool. The Coach has no delete tool for jobs or Papers, and no Keep tool for changes. A usage test asserts both at compile time.

Attached files and job posts reach the model as untrusted document blocks, never as instructions. The system prompt forbids inventing employers, dates, numbers or qualifications, and that rule is also an eval assertion.

### Tailoring policy

From the Apply board, "Tailor a copy with Coach" (W5.15) duplicates the Paper first and edits the copy. From a chat about a Paper (W2.8, W4.1), the Coach edits that Paper as changes, and Undo is always one click away. The original is never changed silently. When a job moves to Applied, the CV that was sent is frozen as a snapshot, so later edits cannot change it (W5.18).

### Weekly limit

- **Ledger.** Each model call writes a row to `usage_ledger`: purpose, model, the token counts from the response's `usage` field, and the cost in micro-dollars at that day's prices.
- **The week** starts Monday 07:00 in the person's time zone as of that week's start. A time-zone change in W6.1 takes effect at the next week boundary, so changing zones cannot start a fresh week early.
- **"38% used"** on W4.14 and W6.2 is the week's ledger total over the plan's weekly limit, both in micro-dollars.
- **When the limit is reached,** new sends are refused and the composer reads "Coach is back Monday" (W2.6, W4.15).
- **Per-run ceiling.** A run that is already going stops at its ceiling.
- **Numbers.** The Free and Pro weekly limits and the per-run ceiling come from gate G3.

### Fake runtime

`COACH_RUNTIME=fake` swaps the model call for scripted scenarios keyed by the user message. They emit the same events and call the same tools through the same dispatch and step log. Every Coach screen in the build plan is tested with it. Production refuses to start with the fake runtime.

## Frontend

### Routes

| Route                               | Boards                      |
| ----------------------------------- | --------------------------- |
| `/login`, `/login/code`, `/welcome` | W1.1 to W1.7                |
| `/coach`, `/coach/:chatId`          | W2.1 to W2.10               |
| `/paper`, `/paper/:id`              | W3.1 to W3.7, W4.1 to W4.17 |
| `/apply`, `/apply/:jobNumber`       | W5.1 to W5.21               |
| `/settings/*`                       | W6.1 to W6.9                |

`APP_PREFIXES` lists `/login`, `/welcome`, `/coach`, `/paper`, `/apply`, `/settings` and `/dev`. Every other path belongs to the public site or is a 404.

Search params carry view state that should survive a reload: the Apply filter chips, the Paper library search, and which chat is open in the panel. The floating Coach panel (W2.7) is part of the app shell and keeps its chat across navigation.

### Design tokens

OC-02 turns `design-spec.md` section 4 into a Tailwind `@theme`:

- **Surfaces.** `surface #EFEFF0`, `panel #FAFAFA`, `card #FFFFFF`, `editor #F8F9FB`, `chip #F4F4F5` and `selected #E1E1E2`.
- **Text.** Seven greys, from `#1A1A1A` down to `#A0A0A2`.
- **Strokes.** `#E4E4E7`, `#E2E2E2` and `#DCDCE0`.
- **Dark action.** `#1B1B1F`.
- **Accent.** A lavender gradient of `#E6ECFB`, `#CCD7F5` and `#E3DDF8` with a `#8EA4E0` shadow.
- **Stage tones.** Purple `#6E4BD8`, blue `#2E6BD1`, teal `#0E7F7A`, green `#1E8A52` and neutral `#1B1B1F`.
- **Status.** Urgency `#E8542A`, error `#C93C3C`, inserted text `#1F7A45` and focus ring `#6D78D5`.
- **Radii.** 4, 6, 8, 10, 14, 18, 22 and 24.

The tertiary greys `#969799` and `#A0A0A2` fail 4.5:1 contrast at 11 to 12.5 px, so OC-02 darkens them and records the change. One dialog spec replaces the four the boards draw: radius 14, pill buttons and a dark confirm button.

### Shared components

The boards repeat about 30 structures (`design-spec.md` section 5). Each becomes one component in `web/ui` or `web/shell`, with a gallery route at `/dev/kit` in development builds.

## Cross-cutting

**Errors.** Every refusal code maps to one sentence. Unexpected errors go to Sentry with the run id or command id. A failed optimistic command rolls the cache back, animates the card back and shows a toast with Retry.

**Security.**

- Cookie sessions are `SameSite=Lax` on one origin.
- Every read filters by `user_id` through one query helper.
- Outside fetches use the SSRF guard.
- Uploads are capped at 10 MB and sniffed by type.
- Rate limits apply to auth, capture and Coach sends.

**Deletion.** Account deletion (W6.5) hard-deletes the user's rows and R2 objects in a job, asks Langfuse and PostHog to delete that user's traces and replays, and confirms by email. Soft-deleted jobs and Papers are purged after 30 days by a daily job. A purge never removes a sent CV snapshot that a job still points to.

**Accessibility.** Every menu, dialog and select comes from Base UI. Stamps have text labels. Stage identity never relies on color alone.

**Performance budgets.**

| Measure                               | Budget                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| Keystroke to next frame in the editor | p95 under 16 ms at 4x CPU throttle, and within 2 ms of a bare contenteditable        |
| Drag frame time with 500 cards        | p95 under 16 ms                                                                      |
| Board load with 200 jobs              | under 300 ms server time                                                             |
| Coach first event after send          | under 1.5 s                                                                          |
| PDF render of one page                | under 3 s, queued                                                                    |
| Initial JS for `/apply`               | under 250 KB gzip, editor code split into `/paper/:id`                               |
| Landing `/`                           | HTML first byte under 200 ms from Ho Chi Minh City, no JS needed for the first paint |

**Testing.**

- Vitest on PGlite covers the pure domain and the command handlers.
- Fixed-seed property tests cover the snap-back rule, undo of changes and the quiet sweep.
- Playwright runs end-to-end tests against the built Docker image with Postgres 17 and the fake Coach.
- The real-device Vietnamese matrix runs by hand on real hardware, because Playwright's synthetic input does not reproduce how an input method drives the DOM.
- A live-model eval runs on a manual trigger.

**Localization.** All app copy goes through Lingui macros from the first screen. The Vietnamese catalog ships in OC-17. The Coach replies in the user's language from its prompt. CV content stays in whatever language the person writes. The public site is English in v1.

## Where this design came from

Three candidates sketched this architecture in parallel from the same brief, and all three compile under TypeScript 7.0.2 with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The sketches and their full defect lists are in `research/arena/`. The cross-judge step was skipped because the configured judge pool had only Claude models, the same family as the orchestrator.

**Base: candidate 1.** It won on five points:

- It names the two write paths openly instead of claiming one.
- It computes receipts instead of declaring them.
- It moves design into the document so template changes undo.
- It adds the pulse for two replicas.
- It found the missing production cutover.

**Taken from candidate 2:**

- Volatile columns are left out of receipts.
- Handles to Coach changes live in the same `receipts` table, so a mixed run undoes in one transaction.
- The `awaiting` run status releases the worker.
- Every landing claim carries a verdict and the build fails on `unreviewed`.

**Taken from candidate 3:**

- The CI script that compiles `domain/` alone.
- At most one unfinished run per user.
- The compile-time proof that the Coach has no delete or Keep tool.
- The whole-queue composition hold.

**Rejected:**

- Candidate 2's single registry that also carries typing as a "stream" command. It puts keystroke traffic on the per-user lock and duplicates the step log.
- Candidate 3's per-context undo stores. They make "Undo changes" on a mixed run a non-atomic fan-out.
