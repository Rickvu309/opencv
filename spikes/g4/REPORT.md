# G4 capture set: report

Run on 2026-11-30 on the cloud box (Linux arm64, Node 24.21.0). Model: `claude-haiku-5-5` through `claude -p --json-schema`; no API key was used.

## Pass predicate (from `docs/rebuild/03-build-plan.md`)

> G4. Capture set. Collect 40 job posts from TopCV, ITviec, VietnamWorks, CareerViet, LinkedIn and Facebook groups. Pass when role and company are right in at least 36 of 40 with paste allowed, and no deadline is invented. Record the server-fetch success rate per site.

## Result per clause

| Clause | Result | Measured | Command | Artifact |
|---|---|---|---|---|
| Collect 40 posts from the six sources | pass, with a skewed mix | 40 posts: CareerViet 11, VietnamWorks 10, LinkedIn 7, Facebook groups 6, TopCV 3, ITviec 3. All three ITviec texts come from public copies of the post on other sites, because itviec.com refused every read | `node scripts/build-set.mjs` | `data/set.json`, `data/posts/`, `data/dropped.json`, `out/paste-attempts.json` |
| Role and company right in at least 36 of 40, paste allowed | pass | run 1: 40/40. run 2: 39/40 (itviec-05 company came back empty) | `bash scripts/rerun.sh` | `out/score.json`, `out/extract-run2/score.json` |
| No invented deadline | pass | 0 invented in both runs, before and after the evidence guard. 16 posts carry a written deadline; all 16 extracted right in both runs | same | same |
| Server-fetch success per site | recorded | table below | `node scripts/server-fetch.mjs` | `out/server-fetch/results.json` |

Labels were written into `data/labels.json` and committed (f5e67cd56) before any model run.

## Server fetch per site

The fetch uses the limits in `02-architecture.md` (8 s timeout, 512 KB cap, 4 redirects), a desktop Chrome user agent, one request every 4 s, sites interleaved.

| Site | Server fetch | What came back | TinyFish read of the post's own URL |
|---|---|---|---|
| TopCV | 0/7 | 403 Cloudflare challenge | 3/7 (bot_blocked otherwise) |
| ITviec | 0/7 | 403 Cloudflare challenge | 0/7 |
| CareerViet | 11/11 | 200 with schema.org `JobPosting` JSON-LD | 11/11 |
| VietnamWorks | 0/10 generic | 200 but no visible text and no JSON-LD. Title, company and `expiredOn` sit in the Next.js `self.__next_f` payload in 10/10 | 10/10 |
| LinkedIn | 0/12 | HTTP 999 on `www` and `vn` hosts | 7/15 on `vn.linkedin.com` (7 closed posts, 1 error); 0/7 on `www` |
| Facebook groups | 0/7 | HTTP 400 error page | 9/10 public posts read with no login; 1 login wall |

## Structured data, no model

`node scripts/structured-score.mjs` writes `out/structured-score.json`.

- CareerViet JSON-LD: role and company right 11/11. `validThrough` is written as `2026-12-31T23:59:00Z`. The date part matches the post's "Hết hạn nộp" in 11/11. Converting it from UTC to Vietnam time gives the next day in 11/11. So OC-08 must take the date part as written, never convert it.
- CareerViet's JSON-LD `hiringOrganization` for careerviet-03 is "CareerViet", and the post names CareerViet as the employer too.
- VietnamWorks payload: a site-specific reader gets role and company right in 9/10 (the naive parser cut "Business Development & Operations" at the escape) and a real `expiredOn` date in 10/10. The visible text only says "Expires in N days", so the model correctly returns no deadline there.

## Extraction

`scripts/extract.mjs` sends each post's text to Haiku 5.5 with a strict schema: `role`, `company` and `deadline`, each with a `value` and an `evidence` that must be an exact substring of the text. A guard then empties any field whose evidence is not literally in the text, and any deadline whose day, month and year are not in its evidence.

- Run 1: p50 4.5 s, p95 6.5 s per post. Run 2: p50 3.9 s, p95 5.6 s. These times include `claude -p` start-up, so they overstate an API call.
- Evidence was a literal substring in every field of both runs.
- Traps passed: LinkedIn pages list other jobs with dates (30/11/2026), CareerViet shows an update date next to the deadline, VietnamWorks gives only relative expiry, itviec-02's mirror says "Hết hạn" with no date, and five posts name no employer (company must stay empty).
- Run 2 miss: itviec-05 (tuyendung.app copy) names "ITviec Recruitment Consulting". The model returned no company, likely because the prompt says not to use the job board as the company. OC-08's prompt should say a recruiter or headhunter named in the post counts as the company.

## Rerun

- `bash scripts/rerun.sh score` re-scores the committed outputs with no network.
- `bash scripts/rerun.sh` runs a fresh extraction of the 40 committed texts into `out/extract-rerun-<time>/` and scores it. Needs a logged-in `claude` CLI.
- `bash scripts/rerun.sh full` also refetches every site and rereads the texts through the TinyFish CLI, then rebuilds the set. It hits the job sites again, so run it rarely.

## Limits of this evidence

- The spike agent (Claude Opus 5.5) wrote the labels, not a person. The extractor is also a Claude model. The operator should spot-check about 10 labels against `data/posts/`.
- The post text is TinyFish's rendered markdown, trimmed to 8,000 characters, with emails and phone numbers replaced by `[email]` and `[phone]`. A person copying from a browser may paste more page clutter. Real pastes from a headed browser were not measured.
- TopCV and ITviec are thin: 3 posts each, and ITviec only through copies on other sites. Collecting 7 TopCV and 7 ITviec posts by pasting from a headed browser is the operator's (this box has no display, and the brief forbids getting around the blocks).
- Facebook group posts were read without logging in. Most groups were not tried, and private groups need a login, which is the operator's.
- The role and company matcher accepts listed aliases and containment. All 40 run 1 values were also checked by eye (see `out/score.json` rows).

## What the root must decide

1. Paste stays a primary path: server fetch reads only CareerViet. TopCV, ITviec, LinkedIn and Facebook need paste.
2. Whether OC-08 adds a VietnamWorks reader for the `__next_f` payload. It is the only way to get a real VietnamWorks deadline, because the visible text has only a relative one.
3. Whether to accept G4 now, or wait for the operator to paste 7 TopCV and 7 ITviec posts from a browser.
