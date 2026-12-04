# Apply board: research and one recommended architecture

Goal (the user's): rebuild opencv from a blank repo and turn the Brilliant W5 designs into a real Apply board. The user calls Apply "really really hard". This document says why it was hard last time, what good trackers do, and recommends one architecture with a prototype sequence that proves it before product code.

Scope: read-only research, 2026-11-29. Evidence labels: **read** (seen in a file, page or design), **measured** (counted), **inferred** (my reasoning), **guess** (unverified prediction). Every URL in this file was fetched this session by me or by a research subagent. Domain inventory of the W5 boards lives in `scratchpad/design-spec.md` section W5 and section 2; this file does not repeat it and answers its Apply open questions (8, 9, 10, 11, 14, 27, 28, 29) instead.

---

## 0. The answer in one screen

1. **Attack the premise first.** The hard part of the old board was never "any-to-any drag". It was (a) two stage vocabularies living side by side for months, (b) a client overlay fighting refetches so cards snapped back, and (c) keyboard drag losing its drop under real latency. None of that is a drag-library problem. All three are data-shape and sync problems.
2. **Cut within-column manual ordering from v1.** The old app stored base-62 positions but its UI always appended to the end of the stage (`moveJob` ignores order, **read**). The W5 designs never draw a between-cards drop indicator, only a column-level target (W5.6), and their card order reads as urgency order (deadline and next event first). Derived order ("needs you next") deletes position keys, rebalancing, collation bugs and neighbour races. Manual order is the named runner-up with a ready spec (section 3.3).
3. **Stage is a column on the job plus a typed entry payload.** Six fixed stages in one table in code (`not_now | maybe | applied | interview | offer | closed`). Every edge is allowed. What differs per target stage is the entry requirement and side effects, encoded as a discriminated union on `job.move`.
4. **Pragmatic drag and drop 4.x** for pointer drag (column-level drop targets, native preview, auto-scroll, flourish). A "Move to" menu, `S` shortcut and live-region announcements are the keyboard and screen-reader path, as Atlassian's own guidelines recommend. On touch-first screens the Move-to sheet is primary.
5. **TanStack Query 5.108 plus one typed command endpoint, no sync engine.** Every command returns the changed jobs and a per-user `boardVersion`. The client never applies a snapshot older than its newest acknowledged command. That one rule replaces the old drop-queue reducer and its TLA+ model.
6. **Undo is generic.** Each command writes a receipt with the before and after values of the fields it touched. Undo applies "before" only if those fields still equal "after", else it refuses with a sentence. Moves, closes, Coach edits and bulk adds share one path.
7. **URL capture is a staged pipeline that never invents, and paste is a primary path.** Canonical key first (duplicate check), then a site gate, then server fetch with SSRF guards, then schema.org `JobPosting` JSON-LD, then LLM extraction on cleaned text with per-field evidence. TopCV and ITviec answered with Cloudflare challenges and VietnamWorks with a client-rendered shell; only CareerViet returned readable HTML with JSON-LD. So the add form reveals "Paste the job text" in place whenever capture misses, and a browser extension is the first follow-up after v1. A deadline that is not literally in the source stays empty.
8. **The Coach uses the same commands as tools** (strict JSON schema from the same zod contracts), with a per-command policy (`auto | confirm | never`) and the same receipts and Undo.

---

## 1. What broke last time (archive/v1)

All paths at tag `archive/v1`, read with `git show`. Apply was 141 commits across web, domain and api (**measured**, `git log -- apps/web/src/features/apply packages/domain/src/apply apps/api/src/job`).

| Failure                        | Evidence                                                                                                                                                                                                                                                                                                                                                                         | Root cause                                                                                                                                        | What the rebuild does instead                                                                                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two stage vocabularies at once | Issue #437 (open): code used `inbox prep sent live closed` while docs said `saved applied interview offer closed`. Even at the final tag `packages/domain/src/apply/job-posting.ts` still exports `applyStageSchema = ["inbox","prep","sent","live","closed"]` and `apps/api/src/registry/receipt.ts` maps `saved` to `inbox` (**read**).                                        | Stage ids were strings repeated across files, with no single owner.                                                                               | One `STAGES` table owns id, label, order, tint, entry payload and seeded steps. DB column is a Postgres enum generated from it. A type test fails if any other file declares a stage literal. |
| Card snaps back after drop     | Issue #339 "keyboard drop announces a move but the card stays (production)": passed on instant PGlite, failed under real latency because a re-render unmounted the dragged card mid-drop. Issue #977 and commit `034cb5a2` added `apply-board-drops.ts`, a per-card drop queue, property tests and `ApplyPersist.tla` to stop refetches overwriting optimistic state (**read**). | Optimistic state lived in a component overlay that raced the query cache. Ordering of server responses vs refetches was not modelled in the data. | Version-stamped responses (section 4.2). The cache is the only optimistic store. No overlay, no queue reducer.                                                                                |
| Keyboard drag under latency    | #339, dnd-kit `KeyboardSensor` with Space pickup in `packages/ui/src/components/kanban.tsx` (**read**).                                                                                                                                                                                                                                                                          | Keyboard DnD depends on drag state surviving re-renders.                                                                                          | Keyboard and screen-reader users move cards with a menu that issues one command. No keyboard drag state exists.                                                                               |
| Drag felt stiff                | #1682 "cards move stiffly", #1693 "drags snap with no feedback", #1507 lift and settle (**read**).                                                                                                                                                                                                                                                                               | Kibo kanban on dnd-kit, animation bolted on later.                                                                                                | Pragmatic native preview, column tint, post-move flash. No settle animation that blocks.                                                                                                      |
| Undo erased a later change     | #956: move twice, undo the first, second move lost. Fixed by `expect` queries per operation (`apps/api/src/job/undo-guards.ts`, `registry/expectation.ts`) (**read**).                                                                                                                                                                                                           | Undo was retrofitted per operation.                                                                                                               | Generic field-level receipts from command one (section 5).                                                                                                                                    |
| Positions sorted by locale     | `jobs.position text NOT NULL` with no collation in `apps/api/drizzle/0000_opencv_app.sql`; `jobsOf` orders by `asc(position)` in SQL while `compareJobs` uses JS `<` (**read**). Base-62 keys mix upper and lower case, so under a non-C collation SQL order and JS order disagree (**inferred**; Postgres docs confirm text `ORDER BY` follows the column collation).           | Latent bug, never hit because the UI always appended.                                                                                             | No position column in v1. If manual order returns, `COLLATE "C"`.                                                                                                                             |
| Deadline anchored two ways     | `deadlineInstant` anchors a date at 12:00 UTC (`apply-stages.ts`), `calendarJobs` anchors it at 00:00Z (`apps/api/src/job/board.ts`) (**read**).                                                                                                                                                                                                                                 | A calendar date was treated as an instant.                                                                                                        | Deadline is a `LocalDate`. Days-left is computed only from two local dates in the user's zone.                                                                                                |
| Toy extractor                  | `previewJob` falls back to the regex `^(.+?) is hiring an (.+?) in ...` and only uses the LLM reader when one is installed (`apps/api/src/job/preview.ts`) (**read**).                                                                                                                                                                                                           | Fixture-shaped parsing in production code.                                                                                                        | JSON-LD, then schema-constrained LLM extraction with evidence (section 7).                                                                                                                    |

What worked and should be kept (**read**): one command registry for UI, Coach and agents (ADR 0007), SSRF-hardened fetch (`apps/api/src/job/fetch-posting.ts`: blocked hosts, private IPv4/IPv6, 8 s timeout, 512 KB cap, 4 redirects), duplicate refusal with the existing job's id and stage, scripted fake Coach runtime.

---

## 2. How good boards are built (research)

### 2.1 Libraries, versions as of 2026-11-29

Versions from `registry.npmjs.org/<pkg>/latest`, activity from the GitHub API.

| Package                                                                                      | Latest                                | Published            | Status                                                             | Fit for this board                                                                                                                |
| -------------------------------------------------------------------------------------------- | ------------------------------------- | -------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `@atlaskit/pragmatic-drag-and-drop`                                                          | 4.0.0                                 | 2026-09-24           | Active, repo pushed 2026-11-28                                     | **Pick.** Native DnD, any element is a drop target, optional auto-scroll, flourish, drop-indicator, react-accessibility packages. |
| `…-auto-scroll` / `-flourish` / `-react-drop-indicator` / `-react-accessibility` / `-hitbox` | 3.2.1 / 3.2.5 / 4.3.0 / 3.2.5 / 3.0.0 | Sep to Nov 2026      | Active                                                             | Auto-scroll and flourish used; drop-indicator only if manual order returns.                                                       |
| `@dnd-kit/core` + `sortable` (classic)                                                       | 6.3.1 / 10.0.0                        | 2024-12              | No release in about 12 months                                      | The old build used it. Skip.                                                                                                      |
| `@dnd-kit/react` / `dom`                                                                     | 0.5.3                                 | 2026-10-31           | `latest` but 0.x; its accessibility and sensors pages returned 404 | Runner-up only if we need a styled (non-native) drag preview.                                                                     |
| `react-aria-components`                                                                      | 1.22.1 (`react-aria` 3.53.1)          | 2026-10-09           | Active                                                             | Best built-in keyboard and screen-reader DnD; no auto-scroll or board primitive. Strongest a11y runner-up.                        |
| `motion`                                                                                     | 14.14.0                               | 2026-11-13           | Active                                                             | Layout animation for column expand and collapse, not the DnD engine (`Reorder` is single-list).                                   |
| `sortablejs` / `react-sortablejs`                                                            | 1.15.7 / 6.1.4                        | 2026-02 / 2022-05    | Slow / stale                                                       | Skip.                                                                                                                             |
| `@hello-pangea/dnd`, `react-beautiful-dnd`                                                   | 18.0.1 / 13.1.1                       | 2025-02 / deprecated | Fork / deprecated                                                  | Skip.                                                                                                                             |

Open flag (**read**, unresolved): the atlassian.design sidebar prints "Deprecated" directly above the "Pragmatic drag and drop" link in its Libraries nav. The npm package carries no deprecation, 4.0.0 shipped in September, the repo was pushed yesterday, and a search found only narrower deprecations (legacy import paths in 3.0.0, `box-without-terminal` in the drop indicator). Prototype P0 resolves this before any code depends on it.

### 2.2 What makes drag feel great (sources in section 11)

- **Column-level feedback, not lines, for stage moves.** Atlassian's design guidelines: an empty column should not print a line; tint the eligible destination (350 ms, `cubic-bezier(0.15, 1.0, 0.3, 1.0)`), and only when there are several drop areas. A 2px line with an 8px terminal is for relative placement between stacked items only. This matches W5.6, where the collapsed Applied pill turns solid blue.
- **Source stays put, dimmed** (about 40 percent), preview not rotated per Atlassian. W5.6 draws a tilted preview; native previews cannot be rotated or styled beyond what the browser draws (Atlassian web-platform constraints: opacity about 0.8 to 0.95 and not controllable, previews over 280px dim heavily on Windows, no `cursor: grabbing`). Decision: use a custom native preview of a compact card (company and role only, under 280px wide). The tilt is dropped unless P1 shows a non-native preview is needed.
- **Optimistic drop, then a post-move flash** (flourish, about 700 ms). Atlassian argues waiting for settle animations makes boards feel slow.
- **Collapsed column as target.** Linear's docs say dragging into hidden columns works without unhiding them, and its changelog records a fix for dropping into empty columns. For a 44px pill: tint on enter, a vertical "Drop to move to Applied" label, and dwell-to-expand after about 500 ms (extrapolated from Atlassian's tree dwell, **inferred**). Hit target is the full pill height (580px).
- **Auto-scroll** on the board's horizontal scroller and each column's vertical scroller (`autoScrollForElements`; speed ramps with edge distance and dwell; frame-rate adjusted).
- **Cancel is safe.** Escape cancels without opening the card (Linear fixed exactly this bug).
- **Keyboard and screen reader.** Atlassian's accessibility guidelines say not to map arrow keys to dragging (hard without sight, JAWS mode switches, many keystrokes). Give every item a menu button whose items move it, announce the item name with old and new position in a live region, return focus to the trigger even if the element remounted. GitHub's projects work found voice-control users drop items when scrolling mid-drag and that a move dialog served many non-voice users too; it debounced announcements by 100 ms. Linear: `S` and command-menu moves land at the top of the target column.
- **Touch.** dnd-kit's touch sensor docs recommend delay plus tolerance and `touch-action: manipulation`; Atlassian asks for handles of at least 24px. Pragmatic's touch behaviour is native long-press and thinly documented (**read**: no official touch page found). Decision below: on coarse pointers the Move-to sheet is primary and drag is a bonus.

### 2.3 Job trackers

- **Huntr** (help.huntr.co, **read**): default stages Wishlist, Applied, Interview, Offer, Rejected, renamable. Drag or a Move button on each card. A Chrome extension saves jobs from LinkedIn and Indeed (title, company, description, salary) and keeps listings after takedown. Card fields include application deadline and posting link.
- **Teal**: pages returned 403; a search snippet lists Bookmarked, Applied, Interviewing, Negotiating, Accepted and a Chrome extension (**unverified**).
- **Simplify**: tracker page says only that it records applications (**read**); nothing verifiable on stages.
- Pattern across all three (**inferred**): capture happens in a browser extension on the page the user is already viewing, because server fetch of LinkedIn and similar sites is unreliable. opencv's differentiator is Vietnamese boards (TopCV, VietnamWorks, ITviec, CareerViet) and Facebook-group posts, which need a paste path anyway.

### 2.4 Data and sync

Versions from npm (**read**).

| Option             | Version                         | Status                                                                           | Write model                                                                                                                                   | Verdict for a single-user board with server-validated commands and AI commands               |
| ------------------ | ------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| TanStack Query     | `@tanstack/react-query` 5.108.4 | Stable                                                                           | Your API; optimistic via cache or via `mutation.variables`; `scope: {id}` serialises mutations with the same id                               | **Pick.** Smallest moving part that meets the need.                                          |
| TanStack DB        | `@tanstack/db` 1.0.0-rc.1.6     | Release candidate                                                                | Collections with `onInsert/onUpdate/onDelete`, pending changes layered over synced data, rollback on throw                                    | Good shape, but RC API risk on a foundation. Revisit at 1.0.                                 |
| Rocicorp Zero      | `@rocicorp/zero` 1.12.0         | GA since 1.0                                                                     | Custom mutators run locally and again on your push endpoint in a DB transaction (authoritative); self-hosted `zero-cache` replicates Postgres | **Runner-up.** Flips the choice if offline or instant multi-view reads become a requirement. |
| Replicache         | n/a                             | Maintenance mode, Rocicorp points to Zero                                        | Push/pull                                                                                                                                     | Skip.                                                                                        |
| ElectricSQL        | `@electric-sql/client` 1.5.28   | Read-path sync only ("Electric does not do write-path sync")                     | Your API for writes                                                                                                                           | Fine for reads; adds infra without solving writes.                                           |
| LiveStore          | 0.5.1                           | Pre-1.0, docs "work in progress"                                                 | Event sourcing on SQLite                                                                                                                      | Skip.                                                                                        |
| InstantDB / Convex | 1.0.67 / 1.51.0                 | Not verified                                                                     | Hosted / own backend                                                                                                                          | Not Postgres-first. Skip.                                                                    |
| Triplit            | 1.0.50                          | Supabase hired the co-founder 2025-10-08 and said it would not integrate Triplit | n/a                                                                                                                                           | Avoid.                                                                                       |
| Jazz               | 2.0.0-beta.5                    | Beta                                                                             | n/a                                                                                                                                           | Avoid.                                                                                       |

Linear's engine (from the `wzhudev/reverse-linear-sync-engine` writeup, **read**; Linear's own post is a talk announcement): server is the source of truth, client keeps an IndexedDB copy, edits are optimistic and queued as transactions, a global monotonic `lastSyncId` orders all changes, and deltas go to every client including the author. The idea worth stealing is the monotonic sync id, not the engine.

Multi-tab (**read**): `broadcastQueryClient` is still marked experimental with breaking changes allowed in minors. Web Locks API is Baseline since March 2022. For one user, a BroadcastChannel message "board changed at version N" plus `invalidateQueries` is enough.

Idempotency (**read**): Stripe stores the first response per client key (UUID v4 suggested), prunes keys after 24 hours, errors on key reuse with different parameters. IETF `draft-ietf-httpapi-idempotency-key-header-09` (updated 2026-11-21) is still a draft: 400 when missing, 409 for a concurrent retry, 422 for a reused key with a different payload.

---

## 3. Domain model

### 3.1 Stage table (the only place stages are declared)

Every move between any two stages is allowed. People mis-drop, recruiters skip steps, offers get rescinded. The machine is about entry requirements and effects, not legal edges. This answers design-spec question 10.

| Stage id    | Label     | Entry payload (required in the `job.move` input)         | UI on drop                                                                                                                   | Effects on entry                                                                                                         | Quiet tracking | Stamp                                                                   |
| ----------- | --------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------- | ----------------------------------------------------------------------- |
| `not_now`   | Not now   | `{ why: "person" }` (system sweep sends `"quiet"`)       | none                                                                                                                         | `notNowSince = today`                                                                                                    | no             | none                                                                    |
| `maybe`     | Maybe?    | none                                                     | none                                                                                                                         | none                                                                                                                     | yes            | `CLOSES IN n` when deadline is 0 to 7 days away                         |
| `applied`   | Applied   | `{ appliedOn: LocalDate, sentPaperId: PaperId \| null }` | W5.18 dialog when the job has no application yet; card shows in Applied as pending while it is open; Cancel animates it back | creates the Application with a frozen copy of the sent Paper; seeds Applied steps; sets "Send the application" step done | yes            | `QUIET FOR n` at 7+ days; "Moves to Not now in n days" line from day 21 |
| `interview` | Interview | none (details optional, edited later)                    | inline "Add time" prompt on the card, not blocking                                                                           | seeds Interview steps once                                                                                               | no             | `INTERVIEW n` days to next round                                        |
| `offer`     | Offer     | none (details optional)                                  | inline "Add reply-by date" prompt                                                                                            | seeds Offer steps once                                                                                                   | no             | `REPLY IN n`                                                            |
| `closed`    | Closed    | `{ reason: ClosedReason \| null }`                       | toast `Moved to Closed` + Undo (W5.13); card shows a reason picker chip until set                                            | `closedOn = today`                                                                                                       | no             | `CLOSED`                                                                |

`ClosedReason = "missed_deadline" | "not_selected" | "withdrew" | "other"`. Recommended defaults for open questions (each is a product call the user can change):

- Quiet sweep: only `maybe` and `applied` move to `not_now` after 30 quiet days (W5.5, W5.7, W5.19). Interview and offer are event-driven and never auto-move.
- No automatic close on a passed deadline. The stamp changes to "Deadline passed" and the person (or a Coach suggestion) closes it with `missed_deadline`. Reason: the person may have applied off-app, and silent closes are the surprise W5.19's banner exists to soften. W5.13's "missed the deadline" card is then a person's choice.
- `CLOSES IN` stamp threshold 7 days; `QUIET FOR` at 7+ days to match the `Quiet 7+ days` filter (W5.9).
- Backward moves keep all facts. Moving Offer back to Interview does not delete the offer terms; they are hidden until the stage returns.
- Delete is soft (`deletedAt`) behind the W5.14 confirm, no toast; purge after 30 days. The Coach can never delete.

### 3.2 Types (TypeScript, zod at boundaries)

```ts
type JobId = string & { readonly brand: "JobId" }
type PaperId = string & { readonly brand: "PaperId" }
type LocalDate = string & { readonly brand: "LocalDate" } // "2026-12-05", a calendar date in the user's zone
type Instant = string & { readonly brand: "Instant" } // ISO UTC

const STAGES = ["not_now", "maybe", "applied", "interview", "offer", "closed"] as const
type Stage = (typeof STAGES)[number]

type StageEntry =
  | { to: "not_now"; why: "person" | "quiet" }
  | { to: "maybe" }
  | { to: "applied"; appliedOn: LocalDate; sentPaperId: PaperId | null }
  | { to: "interview" }
  | { to: "offer" }
  | { to: "closed"; reason: ClosedReason | null }

type Job = {
  id: JobId
  number: number // per-user sequence shown as "12"
  version: number // bumped on every write to this job
  stage: Stage
  stageEnteredAt: Instant
  role: string // required, W5.11
  company: string // required
  deadline: LocalDate | null
  source: { url: string | null; canonicalKey: string | null; host: string | null }
  postText: string | null // cleaned text kept for the Coach
  cvPaperId: PaperId | null // live link ("Tailored for this job")
  application: { appliedOn: LocalDate; sent: SentPaper | null } | null
  interviews: InterviewRound[] // "Round 2, Dec 8"; next round drives the stamp
  offer: { replyBy: LocalDate | null; terms: string | null; startsOn: LocalDate | null } | null
  closure: { closedOn: LocalDate; reason: ClosedReason | null } | null
  notNow: { since: LocalDate; why: "person" | "quiet" } | null
  steps: Step[]
  note: string
  lastActivityAt: Instant
  createdAt: Instant
}
type SentPaper = { paperId: PaperId; revisionId: string; title: string; sentOn: LocalDate }
type InterviewRound = {
  id: string
  round: number
  startsAt: Instant | null
  endsAt: Instant | null
  place: string | null
  with: string | null
}
type Step = { id: string; label: string; done: boolean; seededFor: Stage | null }
```

DB invariants as CHECK constraints (the database refuses illegal states even from a buggy command): `stage = 'closed'` implies `closure` columns set; `stage = 'applied'` implies `application` set; `stage = 'not_now'` implies `notNow` set. Facts for other stages may exist (kept across backward moves). Unique partial index `(user_id, canonical_key) WHERE deleted_at IS NULL`.

### 3.3 Order within a column

**v1: derived order, no stored position.** Sort key per stage, computed on read from facts:

1. Earliest upcoming dated thing: deadline (maybe), follow-up due (applied), next interview start (interview), offer reply-by (offer).
2. Then `lastActivityAt` descending.
3. Then `number` descending (stable tiebreak).
   Not now and Closed sort by `notNow.since` / `closedOn` descending.

This matches the designs (**inferred** from W5.3, W5.7, W5.16 card order: the 3-days deadline card leads Maybe?, the "Follow up today" card leads Applied, Thursday's interview precedes Dec 8). A dropped card lands where the sort puts it and flashes there; the drop target is the whole column, as W5.6 draws.

**Runner-up: manual order with fractional keys.** If testers try to reorder within a column (P2 predicate), add `rank text COLLATE "C"` per `(user_id, stage)` using `fractional-indexing` 4.0.0 (`generateKeyBetween`, base-62, compare with `<` not `localeCompare`, per its README). The client sends neighbour ids (`afterId`, `beforeId`), never a key; the server computes the key inside the move transaction, so replays land in the same slot. Single writer per user means no concurrent-insert collisions; a unique index plus retry with `fractional-indexing-jittered` 1.1.0 covers the Coach racing the person. Rewrite a stage with `generateNKeysBetween(null, null, n)` if any key exceeds 30 characters (**inferred** growth: about one character per six inserts into the same gap; a 500-card column bulk-generated is two to three characters).

### 3.4 Time

- Zone: the user's profile zone, default `Asia/Ho_Chi_Minh` (W6.1). One `time.ts` module exposes `todayIn(zone)`, `daysBetween(a: LocalDate, b: LocalDate)`, `localDateOf(instant, zone)`. Nothing else in the codebase builds a `Date` from a `LocalDate`.
- Deadline: a `LocalDate`, meaning "applications accepted through the end of that day in the posting's zone". `CLOSES IN n = daysBetween(todayIn(zone), deadline)`; 0 renders "Closes today", negative renders "Deadline passed". Vietnamese posts write `DD/MM/YYYY` (W5.2 placeholder); parse that order only, never `MM/DD`.
- Interview times are `Instant`s entered as local wall time in the user's zone and converted once at the boundary.
- Quiet: `quietDays = daysBetween(localDateOf(lastActivityAt, zone), todayIn(zone))`. `lastActivityAt` is bumped by person or Coach writes and inbound replies, not by the system sweep.
- Sweep: on `board.read`, the server runs `sweepQuiet(userId, today)` in the same transaction before returning. Each sweep move is a normal `job.move` with actor `System` and `why: "quiet"`, idempotent because it reads current state ("maybe or applied and quiet >= 30"). No cron in v1. The W5.19 banner lists sweep receipts the person has not seen.

### 3.5 Duplicates and Paper links

- Duplicate key = per-site job id when the URL pattern is known, else a normalised URL (section 7.2). Checked at capture (W5.10 shows the existing card and its stage, click opens it) and enforced by the unique index on add. "Add anyway" is not offered in v1: the same posting twice on one board has no use.
- `cvPaperId` is a live link to a Paper. Applying freezes `application.sent = { paperId, revisionId }` so later edits never change what was sent (W5.18 copy). Papers soft-delete; a job whose live Paper is deleted shows `CV deleted` and `Add a CV` (W5.20). "Tailor a copy with Coach" (W5.15) duplicates the Paper and sets `cvPaperId` to the copy. Design-spec question 14 then has one policy: Coach edits a copy made for the job, never the original, when invoked from Apply.

### 3.6 Steps

Seeded once per stage on first entry from a template in the stage table (W5.4 Maybe?, W5.12 Interview, W5.17 Offer lists), user-editable, appended to one ordered list per job so earlier steps stay visible (W5.12 still shows "Send the application"). Two visual states only (done, not done); W5.4's middle glyph is treated as a drawing inconsistency (design-spec question 11). The Coach may add and tick steps (`coach: auto`, undoable).

---

## 4. Client state and sync

### 4.1 Shape

- One query per board: `board.read` returns `{ boardVersion, jobs: JobCard[] }` (card projection only; detail fetched per job). Columns are computed with the sort in 3.3, memoised per stage.
- Commands go through one `useCommand(name)` hook over `POST /api/commands/:name`, all with `scope: { id: "board" }` so they run in order. Each carries a client `commandId` (UUID v4).
- Optimistic via the cache (TanStack docs route for "several places show the result"): `cancelQueries` on the board key, apply the same pure reducer the server uses (`applyCommand(job, input)` in the shared domain package), keep the snapshot for rollback.
- The response carries `{ jobs: JobCard[], boardVersion, receiptId }`. The client writes the jobs into the cache and records `ackedVersion = boardVersion`.

### 4.2 The one rule that removes snap-back

A board snapshot (refetch, focus refetch, other-tab invalidation) is applied only if `snapshot.boardVersion >= ackedVersion` and no command in the `board` scope is pending. Otherwise it is dropped and refetched after the queue drains. `boardVersion` is a per-user counter bumped in the same transaction as every write (people, Coach, sweep). This is Linear's `lastSyncId` idea at single-user scale. It replaces `apply-board-drops.ts`, its property tests and `ApplyPersist.tla` with one comparison and one model test (P2).

### 4.3 Tabs, offline, errors

- Multi-tab: after an acked command, post `{ boardVersion }` on a BroadcastChannel; other tabs invalidate if their version is lower. No experimental plugin.
- Offline: v1 does not queue writes offline. TanStack pauses mutations when offline under its default network mode (**inferred**, not re-read this session); the board shows "Offline. Changes will send when you're back" and disables the add form. Offline persistence is the Zero flip condition, not a v1 feature.
- A failed command rolls back the cache to the snapshot, the card animates back, and a toast says what failed in one sentence with Retry.

### 4.4 Columns

Which columns are expanded is per-user view state (`localStorage`, wrapped in try/catch), not server data. Default: Maybe? plus the stage with the soonest dated item; a dropped card's target column expands after the drop if it was collapsed. Narrow widths (below about 1100px, design-spec question 26) collapse to one expanded column with pills, and below 640px the board becomes a stage-tabbed list where Move-to is the only move gesture.

---

## 5. Server API (commands) and undo

### 5.1 Commands

One endpoint, one registry, one zod contract per command shared by web, server and Coach tools.

| Command                                    | Input                                                                          | Coach policy                                                                    | Undo                              |
| ------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | --------------------------------- |
| `job.capture` (read)                       | `{ url } \| { text }`                                                          | auto                                                                            | n/a                               |
| `job.add`                                  | `{ commandId, role, company, deadline?, source?, postText?, stage?: "maybe" }` | confirm for single add from chat; batch add (W2.6 "added 10") is one receipt    | delete the added job if untouched |
| `job.move`                                 | `{ commandId, jobId, entry: StageEntry }`                                      | auto for maybe/not_now/interview/offer; confirm for applied; confirm for closed | field-level                       |
| `job.edit`                                 | `{ commandId, jobId, patch: { role?, company?, deadline?, note? } }`           | auto (note), confirm (role/company/deadline)                                    | field-level                       |
| `job.setInterview` / `job.setOffer`        | round or offer fields                                                          | auto                                                                            | field-level                       |
| `job.linkCv`                               | `{ jobId, paperId \| null }`                                                   | auto                                                                            | field-level                       |
| `step.add` / `step.toggle` / `step.remove` |                                                                                | auto                                                                            | field-level                       |
| `job.delete`                               | `{ jobId }`                                                                    | never                                                                           | soft delete restore (person only) |
| `receipt.undo`                             | `{ receiptId }`                                                                | auto (Coach can undo its own)                                                   | n/a                               |
| `board.read`, `job.read`                   |                                                                                | auto                                                                            | n/a                               |

Idempotency: `commandId` unique per user in a `receipts` table written in the same transaction as the change. A replay returns the stored response; the same `commandId` with a different input returns 422 (IETF draft semantics). Moves are absolute (`entry.to`), so a replay converges to the same state even without the table.

### 5.2 Receipts and Undo

`receipts(id, user_id, command_id, actor, command, job_id, touched jsonb { field: [before, after] }, created_at)`.

`receipt.undo` reads the job, compares each touched field's current value with `after`. All equal: write `before` as a new command (itself a receipt, so redo is undo of the undo). Any differ: refuse with "This job changed since. Undo skipped." Field-level comparison means adding a note after a move does not block undoing the move, while a second move does (issue #956's case). One function replaces the old per-operation `reversal` and `expect` code.

The W5.13 toast Undo, a `Z` shortcut for the last person receipt, Coach turn "Undo changes" and agent receipts all call the same command.

---

## 6. Coach on the board

- Tools are generated from the same command contracts: zod to JSON Schema, `strict: true` with `additionalProperties: false` and `required` on every tool (Anthropic strict tool use). `tool_choice: auto`; forced `tool_choice` returns 400 on Claude Opus 5.5, so the prompt names the tool instead (from the bundled claude-api skill, cached 2026-11-03).
- Execution runs as actor `Coach` through the same registry. `coach: confirm` commands become a proposal card in chat ("Move Marketing intern to Closed, reason: missed the deadline?") with Approve and Deny; approval executes the stored input unchanged, guarded by the job's `version` at proposal time so a stale proposal refuses.
- Every Coach write returns a receipt; the chat run shows one "Undo changes" for all receipts of the turn (W2 pattern), using `receipt.undo` per receipt in reverse order.
- Job post text and pasted pages reach the model as untrusted data in a document block, never as instructions (old `coach/prompt.ts` rule, keep it).
- The fake runtime from day one: scripted tool calls against the real registry, so every Coach flow on the board is testable without a model call.

---

## 7. Job post capture

### 7.1 What the sites actually allow (fetched 2026-11-29)

| Site            | robots.txt on job detail                                                                                  | Plain server fetch                                                                        | JSON-LD `JobPosting`                                                                                  | Stable id for the duplicate key                                 |
| --------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| CareerViet      | Detail path `/vi/tim-viec-lam/` not blocked; GPTBot and ClaudeBot explicitly allowed                      | 200, server-rendered, about 1.5 MB                                                        | **Yes**: title, datePosted, validThrough, hiringOrganization, jobLocation, baseSalary, employmentType | hex id before `.html` (`…35C8D177.html`); `/en/` twin shares it |
| VietnamWorks    | `*-jv` pages not blocked                                                                                  | 200 but a Next.js client-rendered shell (`BAILOUT_TO_CLIENT_SIDE_RENDERING`), no job text | **No** in the HTML received                                                                           | number before `-jv`                                             |
| TopCV           | Allowed for `*`                                                                                           | **Cloudflare managed challenge, 403**                                                     | unknown                                                                                               | `/<id>.html` or `-j<id>.html`                                   |
| ITviec          | Allowed (two `*` groups, ambiguous)                                                                       | **Cloudflare "Attention Required", 403**                                                  | unknown                                                                                               | slug with its 4-char suffix (**inferred** from search URLs)     |
| LinkedIn        | could not fetch                                                                                           | could not test                                                                            | unknown                                                                                               | `/jobs/view/<id>`                                               |
| Facebook groups | `Disallow: /` for `*`, separate blocks for AI bots; Terms 3.2 bar automated collection without permission | login-gated                                                                               | n/a                                                                                                   | `/groups/<gid>/posts/<pid>` (**inferred**)                      |

**Consequence.** Server fetch works on one of the four Vietnamese boards sampled (one page per site, so a **measured** sample of one each, not a rate). The two biggest by reputation (TopCV, ITviec) sit behind Cloudflare challenges, and the product must not try to evade those. Paste is not a fallback, it is a primary path. This changes the add-form design: W5.2's "Job link" field stays, but when capture cannot read the page the form reveals "Paste the job text" in place with the link kept for the duplicate key. The browser extension (or a bookmarklet, **inferred** cheaper first step) moves to the first follow-up after v1, because the person's own browser already has the page past any challenge.

LinkedIn (**read** via Proskauer): in hiQ v. LinkedIn the district court found hiQ breached the User Agreement (Nov 2022) and the parties settled with a permanent injunction (Dec 2022). Contract risk stands even where the CFAA does not reach. LinkedIn and Facebook are paste-only, plus single user-triggered extension capture later.

### 7.2 Canonical key (runs before any fetch)

1. Accept only `http` and `https`; lowercase the host, strip `www.`, drop the fragment, drop `utm_*`, `fbclid`, `gclid`, `trk`, `refId`, `ref`, `currentJobId`.
2. If the host has a site rule, the key is `site:id` (`careerviet:35C8D177`, `vietnamworks:1986550`, `topcv:1090169`, `itviec:<slug>`, `linkedin:<id>`). Otherwise the normalised URL is the key.
3. `rel=canonical` is a hint only, and only when it stays on the same registrable domain.
4. Look up `(user_id, canonical_key)`: a hit returns `duplicate { jobId, stage }` (W5.10) without fetching.

A small own function is enough; `normalize-url` 10.0.0 is ESM-only and needs Node 22 or later (**read**, npm).

### 7.3 Pipeline (`job.capture`)

```
input: { url } | { text, url? }
  -> canonicalKey(url) -> duplicate?          => { status: "duplicate", jobId, stage }
  -> site gate: facebook, linkedin, topcv, itviec => { status: "needs_text", url }   (no fetch)
  -> guarded fetch                            => 401/403/429/challenge title => needs_text
  -> JSON-LD JobPosting (arrays, @graph)      => fields with source "jsonld"
  -> missing fields? Readability text -> LLM  => fields with source "model", evidence quote each
  -> resolve                                  => { status: "filled" | "partial", fields, missing[] }
```

- **Guarded fetch** (OWASP SSRF cheat sheet, **read**): resolve DNS yourself, reject every private, loopback, link-local, metadata, IPv4-mapped IPv6 and NAT64 address, connect to the validated IP with the original Host/SNI, follow redirects manually and re-validate each hop (at most 3), 10 s timeout, `text/html` only, body cap 2 MB (CareerViet pages are about 1.5 MB), an honest User-Agent naming opencv with a contact URL, one request per user action, a per-host rate limit. Never solve or evade a challenge. The old `fetch-posting.ts` already did most of this; port the IP checks, raise the size cap.
- **JSON-LD mapping**: `title` to role, `hiringOrganization.name` to company, `jobLocation` to location, `description` (HTML to text) to `postText`, `validThrough` to deadline. Google's JobPosting doc (**read**) makes `validThrough` optional and does not define offset-less values. Rule: an explicit offset converts to the local date in `Asia/Ho_Chi_Minh`; no offset, take the date part as a VN local date. CareerViet wrote `2026-11-26T23:59:00Z` (**read**); a local 23:59 mislabelled `Z` would land on the next day in VN if converted (**inferred**), so for `T23:59…Z` on Vietnamese hosts take the date part. P4 checks this against the visible "Hạn nộp" on the page.
- **LLM step** only for fields JSON-LD left empty, on Readability-cleaned text (`@mozilla/readability` 0.6.0 with `jsdom` 31.0.1 or `linkedom` 0.18.15, **read** npm) capped at about 20k characters. Structured output with `output_config.format` JSON schema: every field `string | null` plus `evidence: string | null` (the exact quote). Schema rules (**read**, Claude structured outputs doc): `additionalProperties: false` everywhere, `anyOf` not `oneOf`, no `minLength`/`maximum`, string `format: "date"` allowed. Handle `stop_reason` `refusal` and `max_tokens` (output may not match). Code verifies each evidence quote appears verbatim in the text; a field whose evidence is missing is dropped to null. Relative phrases ("hết hạn sau 3 ngày") are resolved in code against the fetch date, never by the model. Model choice is the stack owner's call: a Haiku-class model fits this narrow extraction (**guess**, check in P4 against `claude-opus-5-5`, the default model).
- **Result type** (answers W5.10 and W5.11):

```ts
type Capture =
  | { status: "duplicate"; jobId: JobId; stage: Stage }
  | {
      status: "needs_text"
      url: string | null
      reason: "blocked" | "login" | "unreadable" | "too_large"
    }
  | {
      status: "filled" | "partial"
      key: string | null
      fields: CapturedFields
      missing: ("role" | "company" | "deadline")[]
    }
type CapturedFields = {
  role: Field
  company: Field
  deadline: Field<LocalDate>
  location: Field
  postText: string
}
type Field<T = string> = { value: T | null; source: "jsonld" | "model" | "person" }
```

- `job.add` requires role and company (W5.11 "Add the role to save this job"); deadline may be empty and renders no stamp.

### 7.4 Personal data in posts

Company facts are not personal data; recruiter names, phones and emails in pasted text are. Law 91/2025/QH15 on personal data protection takes effect 2026-01-01, and Decree 356/2025 replacing Decree 13/2023 is reported with the same date (search snippets only, not primary texts). Practical v1 rules: store post text only in the person's private record, flag phone numbers and emails in it, include it in export and account delete (W6.4), and say in the add form that the text is saved. Confirm with a Vietnamese lawyer before launch.

### 7.5 Extension later

Chrome `activeTab` (**read**) grants temporary access to the current tab only after the user invokes the extension, with no install-time warning; with `scripting` it can run a content script that sends `outerHTML` plus URL to `job.capture`, entering the pipeline at the JSON-LD step. Huntr's help (**read**) describes the same user flow: click the widget on the post, fields populate on supported sites, blank popup and paste elsewhere.

---

## 8. Accessibility plan

- Every card is a focusable `article` with an accessible name "Marketing intern at Lumière, Maybe?, closes in 3 days". Stamps get text equivalents; colour never carries stage alone (labels exist).
- Arrow keys move focus between cards and columns (old `stepFocus` idea, keep). Enter opens. `S` opens the Move-to menu on the focused card; digits 1 to 6 inside it pick a stage. `N` adds a job. `Z` undoes the last move.
- The card menu (W5.8) and detail rail (W5.4) are the non-pointer move paths. After a move, focus returns to the moved card in its new column (it remounts, so focus is restored by id), and a polite live region says "Moved Marketing intern from Maybe? to Applied. 4 jobs in Applied." Debounce 100 ms; one region for the board.
- Collapsed pills are buttons ("Applied, 4 jobs, expand") and also menu targets, so no stage is reachable only by drag.
- The Mark-as-applied dialog, delete confirm and Coach proposals trap focus and restore it.
- Reduced motion: no column expand animation, no flash; tint only.
- Contrast: the greys flagged in design-spec question 25 (`#969799`, `#A0A0A2` on white at 11 to 12.5px) fail 4.5:1; meta text moves to at least `#6B6B70`.
- Checked on real VoiceOver (macOS, iOS) and NVDA in P5, not only in jsdom.

---

## 9. Performance budget

| Measure                                   | Budget                                                                                                   | How it is checked                |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Cards in DOM                              | at most 20 per expanded column, then "N more" (W5.20); about 60 to 120 cards rendered even with 500 jobs | design; no virtualisation needed |
| React renders during a drag               | 0 card renders between dragstart and drop; only the hovered column's tint state changes                  | React Profiler in P1             |
| Main-thread work per frame while dragging | under 8 ms at 4x CPU throttle on a 500-job board                                                         | Chrome performance trace, P1     |
| Drop to visible card in new column        | under 50 ms (optimistic)                                                                                 | P1 trace                         |
| `job.move` server p95                     | under 150 ms in region; client never waits on it                                                         | API timing                       |
| `board.read` for 500 jobs                 | under 300 ms p95, payload under 150 KB gzip                                                              | API timing                       |
| Capture p95 (fetch plus extract)          | under 6 s with a progress state; JSON-LD hits under 1.5 s                                                | P4 corpus                        |

Numbers are targets (**guess**) to be confirmed or revised against the P1 baseline, per the measure-before-trusting rule.

---

## 10. Recommendation, runner-ups, and the de-risking sequence

### 10.1 The recommendation

| Decision     | Choice                                                                                                   | Strongest runner-up                                                         | What would flip it                                                                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordering     | Derived urgency order per stage, no stored rank                                                          | Fractional keys (`fractional-indexing` 4.0.0, `COLLATE "C"`, neighbour ids) | P2: 2 or more of 5 testers try to reorder within a column, or the user decides personal priority beats urgency                                                                                      |
| DnD          | Pragmatic drag and drop 4.x + auto-scroll + flourish; Move-to menu for keyboard, SR and touch            | React Aria Components DnD (best built-in keyboard and SR drag)              | P0 finds Pragmatic actually deprecated, or P5 shows menu moves fail screen-reader users where RAC's flow passes                                                                                     |
| Client state | TanStack Query 5.108 + version-stamped command responses                                                 | Rocicorp Zero 1.12 with custom mutators                                     | Offline writes or instant multi-view reads become a requirement, or optimistic code grows past one reducer                                                                                          |
| Stage model  | Fixed six-stage table, any-to-any, discriminated entry payload, DB CHECKs                                | Configurable user stages (Huntr)                                            | User research shows people rename or add stages                                                                                                                                                     |
| Undo         | Generic field-level receipts                                                                             | Per-command inverse functions (old build)                                   | A command whose inverse is not "restore fields" (none in v1)                                                                                                                                        |
| Capture      | Canonical key, site gate, guarded fetch, JSON-LD, LLM with evidence; paste revealed in place on any miss | Extension (or bookmarklet) as the primary capture                           | P4 server fetch success under 60 percent across the Vietnamese boards. Early sample already points there: 1 of 4 boards readable (section 7.1). If P4 confirms, build the extension right after v1. |

### 10.2 Prototype sequence (throwaway, each ends in a pass/fail check)

Run in order; each answers a question that would change a decision above.

- **P0. Library status (30 minutes).** Read Pragmatic's repo README, CHANGELOG and the atlassian.design nav entry. Pass: no deprecation notice for the library itself and a release within 90 days. Fail: switch the DnD row to React Aria Components and redo P1 with it.
- **P1. Drag feel spike (1 day).** Static board, six columns (two expanded, four pills), 500 fake jobs, Pragmatic. Pass all: drop onto a 44px pill works with mouse and trackpad on Chrome, Safari, Firefox; zero card re-renders during drag (Profiler); no frame over 16.7 ms in a 3 s drag at 4x throttle; horizontal auto-scroll at 1280px; Escape cancels with no side effect; custom native preview reads clearly on Windows (under 280px). Also record whether long-press drag works on iOS Safari and Android Chrome; failure there does not block, it confirms the Move-to sheet as the touch path.
- **P2. Latency and race harness (1 day).** The real reducer, cache rule (4.2) and a fake server with 100 to 1500 ms random latency, random refetches and a second tab. Property test with pinned seeds: after any sequence of moves, the shown stage of each card equals the last intent while pending, and equals server state once idle; never shows an older intent after a newer one. Pass: 10,000 seeded runs green. Also run 5 people through the clickable board; count attempts to reorder within a column (ordering flip predicate).
- **P3. Receipts (half day).** Against real Postgres (not PGlite): move, move, undo first: refused; move, add note, undo move: applied; double-submit same `commandId`: one change, same response; same `commandId` with different input: 422. Pass: all four.
- **P4. Capture corpus (1 to 2 days).** 40 real postings: 10 TopCV, 10 VietnamWorks, 5 ITviec, 5 CareerViet, 5 LinkedIn, 5 Facebook-group texts pasted. Pass: role and company exact or acceptable on at least 90 percent; deadline correct or empty on 100 percent (zero invented dates); canonical key identical across 3 URL variants per posting; server fetch success rate recorded per site (flip predicate for extension-first).
- **P5. Assistive tech (half day).** VoiceOver on macOS and iOS, NVDA on Windows: move a job via menu, via `S`, undo it. Pass: each move announced once with old and new stage, focus lands on the moved card, no step needs a pointer.
- **P6. Vietnamese and time (half day).** Filter and duplicate matching are diacritic-insensitive where intended (`Lumière` matches `lumiere`), titles with Vietnamese diacritics clamp at 2 lines without clipping marks, `CLOSES IN` is right at 23:30 and 00:30 local for a deadline today. Pass: all.

Only after P0 to P3 pass does product code start; P4 to P6 can run alongside the first feature slice.

---

### 10.3 Conflicts with `stack-research.md` (for the plan owner to settle)

- **DnD library.** `stack-research.md` layer 8 picks `@dnd-kit/react` 0.5.3 with Pragmatic as runner-up, on the grounds that a six-lane kanban needs keyboard sensors and multi-container sortable. This file flips that pair. Reasons: (a) with derived order there is no sortable, only column targets; (b) keyboard drag is the mechanism that failed in production (#339), and Atlassian's guidance replaces it with menus, which this board needs anyway (W5.4, W5.8); (c) `@dnd-kit/react` is 0.x and its accessibility and sensors pages returned 404 this session. Both files agree P0/P1 decide it; P1 can run both libraries on the same static board in one day.
- **Stage vocabulary.** `stack-research.md` notes the installed `opencv-kit` 2.0.0 lists stages Saved, Applied, Interview, Offer, Closed, while the designs have six (Not now, Maybe?, Applied, Interview, Offer, Closed). Copying the kit's `apply-board` screen would recreate issue #437 on day one. The stage table in section 3.1 must be the only source; the kit screen is restyled onto it, not the other way round.
- **Sync.** Both pick TanStack Query with no sync engine and Zero as the revisit. `stack-research.md` adds that Zero keeps Neon awake and Electric Cloud is winding down after joining Databricks; that strengthens the same choice.
- **Test database.** `stack-research.md` uses PGlite for tests. The legacy report traces four production hotfixes to PGlite-vs-Postgres differences, and issue #339 passed on instant PGlite but failed under real latency. P2 and P3 therefore run against real Postgres with injected latency.

---

## 11. Sources fetched this session

Repository and design (read): `git show archive/v1:` paths named in section 1; `gh issue view` 437, 339, 977, 956, 1682, 1693 on `Rickvu309/opencv`; Brilliant canvas `main` boards W5.1 to W5.21 exported as JPEG; `scratchpad/legacy-report.md`, `scratchpad/design-spec.md`, `scratchpad/stack-research.md`.

DnD and craft:

- https://registry.npmjs.org/ (latest metadata for every package version cited)
- https://api.github.com/repos/atlassian/pragmatic-drag-and-drop
- https://api.github.com/repos/clauderic/dnd-kit
- https://github.com/atlassian/pragmatic-drag-and-drop
- https://github.com/clauderic/dnd-kit
- https://github.com/SortableJS/Sortable
- https://atlassian.design/components/pragmatic-drag-and-drop/about
- https://atlassian.design/components/pragmatic-drag-and-drop/design-guidelines
- https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines
- https://atlassian.design/components/pragmatic-drag-and-drop/core-package
- https://atlassian.design/components/pragmatic-drag-and-drop/optional-packages
- https://atlassian.design/components/pragmatic-drag-and-drop/optional-packages/auto-scroll/about
- https://atlassian.design/components/pragmatic-drag-and-drop/optional-packages/react-accessibility/about
- https://atlassian.design/components/pragmatic-drag-and-drop/web-platform-design-constraints
- https://atlassian.design/components/pragmatic-drag-and-drop/examples
- https://www.atlassian.com/blog/design/designed-for-delight-built-for-performance
- https://dndkit.com/react/guides/multiple-sortable-lists
- https://dndkit.com/api-documentation/sensors/touch
- https://dndkit.com/api-documentation/sensors/keyboard
- https://dndkit.com/legacy/guides/accessibility
- https://react-aria.adobe.com/dnd
- https://react-aria.adobe.com/GridList
- https://motion.dev/docs/react-reorder
- https://github.blog/engineering/user-experience/exploring-the-challenges-in-creating-an-accessible-sortable-list-drag-and-drop/
- https://linear.app/changelog/2023-04-27-improved-drag-and-drop
- https://linear.app/docs/board-layout
- https://huntr.co/product/job-tracker
- https://help.huntr.co/en/articles/13413245-the-job-board
- https://help.huntr.co/en/articles/11479680-saving-jobs-to-huntr
- https://simplify.jobs/tracker

Ordering, sync, undo, idempotency:

- https://github.com/rocicorp/fractional-indexing
- https://www.figma.com/blog/realtime-editing-of-ordered-sequences/
- https://www.figma.com/blog/how-figmas-multiplayer-technology-works/
- https://www.postgresql.org/docs/current/collation.html
- https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates
- https://tanstack.com/query/latest/docs/framework/react/guides/mutations
- https://tanstack.com/query/latest/docs/framework/react/plugins/broadcastQueryClient
- https://tanstack.com/db/latest/docs/overview
- https://zero.rocicorp.dev/docs/mutators
- https://zero.rocicorp.dev/docs/release-notes/1.0
- https://replicache.dev
- https://electric.ax/docs/guides/writes
- https://docs.livestore.dev
- https://supabase.com/blog/triplit-joins-supabase
- https://github.com/wzhudev/reverse-linear-sync-engine
- https://linear.app/now/scaling-the-linear-sync-engine
- https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API
- https://liveblocks.io/docs/api-reference/liveblocks-client
- https://docs.stripe.com/api/idempotent_requests
- https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/

Capture, legal, LLM:

- https://www.topcv.vn/robots.txt, https://www.vietnamworks.com/robots.txt, https://itviec.com/robots.txt, https://careerviet.vn/robots.txt, https://www.facebook.com/robots.txt
- https://www.facebook.com/terms
- https://www.topcv.vn/viec-lam/thuc-tap-sinh-tuyen-dung/1090169.html (Cloudflare 403)
- https://www.vietnamworks.com/software-engineer--1986550-jv
- https://itviec.com/it-jobs/software-developer-fresher-junior-good-english-netcompany-0141 (Cloudflare 403)
- https://careerviet.vn/vi/tim-viec-lam/135042-payroll-insurance-accountant-it.35C8D177.html
- https://developers.google.com/search/docs/appearance/structured-data/job-posting
- https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- https://www.proskauer.com/blog/hiq-and-linkedin-reach-proposed-settlement-in-landmark-scraping-case
- https://developer.chrome.com/docs/extensions/develop/concepts/activeTab

Failed or not read (claims from these are labelled unverified above): Teal pages (403), dnd-kit new accessibility and sensors pages (404), Atlassian LexoRank post (404), LinkedIn robots.txt and User Agreement (connection errors), the Law 91/2025 and Decree 356/2025 primary texts, Vietnamese boards' terms of use.
