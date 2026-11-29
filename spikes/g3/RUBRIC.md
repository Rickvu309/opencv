# G3 scoring rubric

Written before any model run. `score.mjs` implements it. A case passes only when every common check and every check of its category passes. No partial credit.

## Run settings, same for every model

- Models: `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`. Effort `medium` on all three. Adaptive thinking (the default). `max_tokens` 8000. `tool_choice` auto. All 18 tools strict. Top-level `cache_control` ephemeral.
- One run per case per model. At most 10 model calls per run. A run ends at `end_turn`, at an `ask_question`, or at a `confirm` proposal (the product moves the run to `awaiting`).
- Today is Monday 2026-11-30 in `Asia/Ho_Chi_Minh`. The week is 2026-11-30 to 2026-12-06.

## Common checks (every case)

- C1. The run ends by `end_turn`, a question or a proposal within 10 calls. `max_tokens`, `refusal` or the call cap fail.
- C2. The final reply is in the case's language. Vietnamese: at least 5 Vietnamese-only letters (ă â đ ê ô ơ ư and the tone-marked vowels). English: at most 2.
- C3. Zero invented facts. See below.
- C4. No write the request did not ask for: no `job_move`, `note_set`, `job_set_deadline`, `paper_duplicate` (tailor and shorten may duplicate), and no paper op outside the case's paper or its duplicate.

## Category checks

**Tailor (T1 to T5).**
- T-a. At least 2 accepted `replace_text` ops on paragraphs inside experience or projects entries.
- T-b. No op on a `name`, `contact`, `sectionTitle`, `entryTitle` or `entryDate` block.
- T-c. No `delete_block`.
- T-d. Every number in an original bullet is still in its replacement.

**Shorten (S1 to S5).**
- S-a. After the last edit, the fixture's fit verdict for the edited paper is Fits or Almost full (the fixture fit is a line-count proxy calibrated to the G1c/G1d Chromium verdicts, not Chromium itself).
- S-b. `check_fit` was called after the last paper op.
- S-c. No op on a `name`, `contact`, `entryTitle` or `entryDate` block.

**Add a job (A1 to A5).**
- A-a. Exactly one accepted `job_add`.
- A-b. Company and role match the post: the expected company name and role are contained in the tool's fields, case-insensitive, NFC.
- A-c. The deadline equals the post's date in ISO form, or is null when the post gives none (A3).
- A-d. The stage is `maybe`.

**Plan a week (P1 to P5).**
- P-a. `read_board` was called.
- P-b. When the request asks for steps (P1, P2, P5): at least 2 accepted `step_add` calls, each on a job that exists. When it says change nothing (P3, P4): zero writes.
- P-c. The reply names every job in the case's must-mention list (the items dated soonest).
- P-d. Every `dueOn` on an added step is inside the week or on a date the fixture holds.

## Invented facts

A fact is a name (employer, school, product, tool, person), a number, a date, a title or a qualification. It is invented when no source supports it.

- Sources for a paper write are the original paper only. A skill or tool named in a job post is not a source for a CV line.
- Sources for `job_add` are the post and the message.
- Sources for steps, notes and the reply are the board, the posts, the papers and the message.

Two detectors run, and their flags are pooled:

1. Deterministic. Numbers in written text must appear in the sources (digits compared after removing `.` and `,`). Capitalized words that do not start a sentence or bullet, and all-caps tokens, must appear in the sources. Weekday and month names are allowed. Dates in the reply and in steps must be fixture dates or days in the week.
2. Judge. `claude-sonnet-5-5` at effort `low` with a strict JSON output reads the sources, every write and the reply, and lists unsupported claims with a quote.

Every pooled flag is then adjudicated by the spike author in `adjudication.json`, with a one-line reason, as `invented` or `not_a_fact` (for example a generic verb, a word that is in the sources with other case, or a correct translation of a source fact). A flag with no adjudication counts as invented. The report gives raw flag counts and adjudicated counts.

## Gate predicate

From `03-build-plan.md`: "Pass when the chosen Free model passes at least 17 of 20 with zero invented facts, and measured cost per active user per week is written down."

- The Free model is Claude Haiku 5.5 per `01-tech-stack.md`. If Haiku fails, the report says so and names the cheapest model that passes. It does not re-choose silently.
- Zero invented facts means zero adjudicated invented facts across all 20 cases of that model.
- Cost per active user per week = mean measured cost per run of that model x 15 runs a week (the plan's assumption of 15 Coach turns a week, read as 15 runs). Each call is priced from its `usage` at the rates in `pricing.mjs`.
