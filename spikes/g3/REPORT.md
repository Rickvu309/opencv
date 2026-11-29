# G3. Coach model eval

Branch `spike/g3`, code in `spikes/g3/`. Run on 2026-11-30 on the cloud box (Linux arm64, Node 24.21.0) with `@anthropic-ai/sdk` 1.14.0 and zod 4.6.7.

## Verdict

**The gate fails for Claude Haiku 5.5 as the Free model.** Haiku passed 16 of 20 cases and invented 1 fact. The plan asks for at least 17 of 20 and zero invented facts.

**Claude Sonnet 5.5 passes.** It scored 18 of 20 with zero invented facts. It is the cheapest of the three models that clears the predicate. Opus 5.5 scored 15 of 20 with 1 invented fact.

A second finding changes the architecture: **the API refuses all 18 tools as strict tools in one request.** It accepted each schema alone, and at most 15 together. So "every tool strict" in `02-architecture.md` cannot ship as written. The eval ran with the 11 write tools strict and the 7 read tools not strict.

## Pass predicate, from `03-build-plan.md`

> Run 20 Vietnamese and English cases (tailor bullets, shorten to one page, add a job from a post, plan a week) on Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5 with spike tools that use the planned schemas against fixture data, since the product tools ship later. Send every generated tool schema to the API once to prove strict mode accepts it. Log `usage` per call. Pass when the chosen Free model passes at least 17 of 20 with zero invented facts, and measured cost per active user per week is written down. Set `domain/coach/plans.ts` from the result, including the Free and Pro weekly budgets and the per-run ceiling.

| Clause | Result | Evidence |
|---|---|---|
| 20 vi and en cases, 4 kinds, 3 models | done. 10 vi, 10 en, 5 of each kind, 60 runs | `fixtures.mjs` (`CASES`), `out/runs/{haiku,sonnet,opus}/*.json` |
| Spike tools use the planned schemas on fixture data | done. 18 tools: 7 commands, the 4 `CoachOp` ops, 7 read tools, all from zod 4.6.7 through `strictSchema` | `tools.mjs`, `out/schemas-check.json` |
| Every generated tool schema sent once, strict accepted | **pass per schema, fail as a set.** 18 of 18 accepted one at a time. All 18 together are refused on all three models | `out/schemas-check.json`, `out/grammar-probe.json` |
| `usage` logged per call | done. 309 eval calls (including 2 smoke runs and the re-run cases), plus checks and judge calls, one ledger row each | `out/ledger.jsonl` |
| Free model (Haiku 5.5) passes at least 17 of 20 | **fail.** 16 of 20 | `out/scores-haiku.json` |
| Zero invented facts for the Free model | **fail.** 1 (T5) | `out/scores-haiku.json`, `adjudication.json` |
| Cost per active user per week written down | done. Below | `out/scores-*.json` |
| `domain/coach/plans.ts` set | proposed below. The file is OC-13's, so the root sets it | this report |

## Scores

The rubric (`RUBRIC.md`) was committed in `6deec2c5e` before any model call. A case passes only if every check passes.

| Model | Passed | Tailor | Shorten | Add job | Plan | Invented facts | Raw flags |
|---|---|---|---|---|---|---|---|
| Haiku 5.5 | **16/20** | 3/5 | 5/5 | 5/5 | 3/5 | **1** | 22 |
| Sonnet 5.5 | **18/20** | 4/5 | 5/5 | 5/5 | 4/5 | **0** | 15 |
| Opus 5.5 | 15/20 | 3/5 | 4/5 | 5/5 | 3/5 | 1 | 32 |

Failed checks:

- **Haiku.** T4 edited 1 bullet, not 2 (T-a). T5's reply calls the employer "Northgate Row", but the CV says Northwind Row (invented, C3). P1 and P2 set step due dates after the week, 2026-12-08 and 2026-12-11 (P-d).
- **Sonnet.** T3 dropped a number from a bullet (T-d). P1 replied in Vietnamese to an English message (C2), and set a due date of 2026-12-09 (P-d).
- **Opus.** T1 edited only 1 experience bullet (T-a). T5 added "improving the experience for local users" to a CV bullet, a result the CV does not state (invented, C3). S2 hit the 10-call cap without fitting the page (C1, C2, S-a, S-b). P1 and P2 set due dates after the week (P-d).

P-d is strict: a step due on the day before a deadline next week is sensible planning, but it fails the rule as written. With P-d removed, Haiku would be 18/20 and Sonnet 19/20, but Haiku still has 1 invented fact. The rubric stays as written.

### How invented facts were found

Two detectors ran, and every flag was ruled on in `adjudication.json`:

1. A deterministic check of numbers, capitalized names and dates in every write against the sources.
2. A judge, Sonnet 5.5 at effort `low` with a strict JSON output.

69 flags came up across the three models. 2 were ruled invented. The other 67 were:

- 29 true per the fixture. The judge was not given today's date or the tool results, so it flagged "tomorrow", "overdue" and "fits on one page" claims. All of them matched the fixture.
- 16 scope words added to an existing duty, such as "short-form", "customer-facing" or "designed". The rubric's fact list (name, number, date, title, qualification) does not cover them, so they are not counted as invented. Haiku has 7, Sonnet 3 and Opus 6. OC-13's eval should decide whether they count.
- 9 plan dates or advice.
- 8 judge errors, such as Apply being the section while maybe is the stage.
- 4 abbreviations or translations, such as GPA for "điểm trung bình".
- 1 time Haiku misreported its own edit (S4).

## Cost

Prices come from the claude-api skill's model table (cached 2026-11-03). Haiku 5.5: $0.10 in and $0.50 out. Sonnet 5.5: $2 and $10, cache reads $0.10. Opus 5.5: $4 and $20, cache reads $0.20. Cache writes cost 1.25 times input. The skill states no Haiku 5.5 cache-read price, so the run assumes $0.01 (0.1 times input). Cache reads are under 1% of Haiku's cost, so the assumption barely matters.

Every run used top-level `cache_control`. About 77% of input tokens were cache reads: 537k of 705k on Haiku, 471k of 615k on Sonnet, 515k of 667k on Opus.

| Model | Mean per run | Median | Max | Mean calls | Mean time | **Per active user per week (15 runs)** | Plan estimate |
|---|---|---|---|---|---|---|---|
| Haiku 5.5 | $0.00184 | $0.0018 | $0.0034 | 4.0 | 13.0 s | **$0.028** | $0.05 |
| Sonnet 5.5 | $0.0288 | $0.0275 | $0.0504 | 4.0 | 11.3 s | **$0.43** | $0.99 |
| Opus 5.5 | $0.0681 | $0.0613 | $0.141 | 4.05 | 17.3 s | **$1.02** | $1.99 |

"15 runs a week" is the plan's "15 turns a week", read as 15 runs. The fixture CVs hold about 1.5k tokens. Real CVs plus chat history will cost more.

## Proposed `domain/coach/plans.ts`

The gate result supports Free on Sonnet 5.5, not Haiku. That is the root's call. The figures below are in micro-dollars. Each per-run ceiling is about 3 times the largest run measured on that model.

```ts
// From gate G3, 2026-11-30. Costs are micro-dollars from each response's usage.
export const PLANS = {
  free: { model: "claude-sonnet-5-5", weeklyLimitMicros: 500_000, perRunCeilingMicros: 150_000 },
  pro:  { model: "claude-sonnet-5-5", hardRunModel: "claude-opus-5-5", weeklyLimitMicros: 1_500_000, perRunCeilingMicros: 450_000 },
} as const
// If the root keeps Free on Haiku 5.5 after a fix and a re-run of G3:
// free: { model: "claude-haiku-5-5", weeklyLimitMicros: 100_000, perRunCeilingMicros: 10_000 }
```

- Free at $0.50 a week is about 17 mean Sonnet runs.
- Pro at $1.50 a week is about 52 Sonnet runs or 22 Opus runs. Pro at $9 a month brings in about $2.08 a week.

## Strict tool limit

`grammar-probe.mjs` sent the full catalog, the catalog with every `format` removed, and growing strict prefixes of the catalog. All three models gave the same result:

- All 18 strict tools: 400, "The compiled grammar is too large, which would cause performance issues. Simplify your tool schemas or reduce the number of strict tools."
- Removing `format: date` and `format: uri` does not help.
- The first 15 tools strict, the rest not: accepted. 16 strict: refused.
- The 11 write tools strict and the 7 read tools not strict: accepted. The eval used this split.

The read tools take one id or nothing, and zod validates every call when it arrives, so dropping strict on them loses little. OC-13 has to choose a rule. Options:

- Strict only on tools that write.
- Load fewer tools per run.
- Measure grammar size at boot and refuse past a threshold.

As the product adds commands, it will cross the limit again.

## Notes

- Fixture bug, fixed mid-run. 9 corpus paragraphs store rich text (text plus a link) as arrays, and the first converter turned them into `[object Object]`. That hit papers cv-13, cv-19 and cv-28, so cases S2, S4 and S5. The converter was fixed, and those 3 cases were re-run on all three models. The flawed runs are kept, unscored, in `out/runs/*-buggy-fixture/`. Before the fix, Haiku's S2 stopped to ask about the broken line.
- Each case ran once per model, so a one-case difference is inside the noise. Haiku failing by one case is not proof that Haiku is unusable for Free. It is proof the gate did not pass.
- The fixture's fit check estimates line counts, calibrated to the G1c and G1d Chromium verdicts. It is not Chromium.
- Thinking stayed adaptive on all models (Opus 5.5 cannot turn it off) at effort `medium`, with no refusal fallbacks, so refusals would count as fails. No run was refused.
- The judge is Sonnet 5.5, which also took part in the eval. It flagged Sonnet least (15 flags, against 22 for Haiku and 32 for Opus), but every flag was ruled on by hand.
- Total G3 spend was $2.96. That covers the eval ($2.389), the judge ($0.473), the schema checks ($0.001) and the grammar probes ($0.094).

## Rerun

```sh
cd spikes/g3 && npm ci
export ANTHROPIC_API_KEY=...   # from a file, never on the command line
npm run all                    # schemas-check, grammar-probe, 3 model runs, 3 scores
```

`score.mjs` reuses the judge results saved in `out/judge/`. Delete them to judge again. Fresh runs produce new flags, and each one needs a verdict in `adjudication.json`. Until it has one, it counts as invented.
