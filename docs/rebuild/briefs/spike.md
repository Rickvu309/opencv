# Gate spike brief

Every gate spike agent in the opencv rebuild reads this file first, then the gate-specific brief the root gives it.

## The goal

The operator wants opencv rebuilt from `docs/rebuild/03-build-plan.md`. The plan builds no product code on a part a gating prototype has not proven. Your spike proves or disproves one gate, so the PRs it blocks can start or switch.

## Read first

1. `/Users/quanvu/.claude/skills/poteto-mode/SKILL.md` in full, including its Principles section.
2. `GLOSSARY.md`, `docs/rebuild/01-tech-stack.md`, `docs/rebuild/02-architecture.md`.
3. Your gate's box in "Run the gating prototypes" in `docs/rebuild/03-build-plan.md`, and the research sections your brief names.

Read the docs from `/Users/quanvu/OpenCV`, which stays on branch `docs/rebuild-plan`. Do not edit that checkout.

## Where you work

- `git -C /Users/quanvu/OpenCV fetch origin && git -C /Users/quanvu/OpenCV worktree add /Users/quanvu/OpenCV-wt/<gate> -b spike/<gate> origin/main`.
- Put all code under `spikes/<gate>/`. It is throwaway and never merged. Push the branch. Open no PR.
- Node 26.13.1 is at `$(mise where node@26.13.1)/bin`. Put it first on `PATH`. Use pnpm through `corepack pnpm@12.23.0` or npm.
- Pin the exact versions `01-tech-stack.md` names.
- Docker runs on colima. If `docker ps` fails, run `colima start` and wait.

## What you deliver

1. The spike code and a script that reruns every measurement. A reviewer must be able to run one command and get your numbers again.
2. Raw artifacts (logs, JSON results, screenshots, PDFs) under `spikes/<gate>/out/`, committed.
3. `spikes/<gate>/REPORT.md`: the pass predicate copied from the plan, then for each clause of it, the measured result, the command that produced it, and the artifact path. Say plainly which clauses passed, which failed, and which need the operator's hardware and could not run here. Never round a fail into a pass. A measurement you could not take is "not measured", never "pass".
4. A pushed branch. Report the branch name and head SHA.

## Rules

- A clause that needs real devices (a phone, Windows, a 2020 laptop, real Safari) is the operator's. Prepare everything they need to run it in minutes and describe it in the report, but do not fake it with an emulator and call it a pass. You may run an emulated or throttled proxy as extra evidence if you label it as a proxy.
- Free models never see secrets. Never commit keys.
- No comments that narrate. The assertion or log string documents each step.

## Report

Return: branch, head SHA, a table of each predicate clause with result (pass, fail, not measured, operator) and evidence path, the one command that reruns it, and anything the root must decide.
