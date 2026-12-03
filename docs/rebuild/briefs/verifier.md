# Verifier brief

Read /home/quan/.claude/skills/poteto-mode/worker.md before anything else.

Every verifier in the opencv rebuild reads this file first, then the PR-specific brief the root gives it. A verifier judges one PR at one exact head SHA. It never edits the PR's code, never pushes to its branch, never merges and never deploys.

## The goal

The operator wants opencv rebuilt from `docs/rebuild/03-build-plan.md`. Each PR (OC-01 to OC-18) stops at merge-ready with a clean verdict at its exact head. The operator lands the stack bottom-up.

## Read first

1. `GLOSSARY.md`, `docs/rebuild/01-tech-stack.md` and `docs/rebuild/02-architecture.md`, from `/home/quan/projects/opencv` (branch `docs/rebuild-plan`, do not edit it).
2. In `docs/rebuild/03-build-plan.md`: your PR's section (its Verify, unit; Verify, live; Verify, perf; and Review gate blocks), then "Verdict and merge, for every PR" and "Boot recipe, for every live lane".
3. The blocking rule, step 4 of `/home/quan/.claude/skills/poteto-mode/playbooks/autopilot-full.md`: block only for a problem you can show, and only a bug a person would hit, a failed gate or a wrong shipped doc blocks. Everything else is a follow-up.
4. A finished verify report to copy the shape from: `/home/quan/tmp/oc01-verify-report.md` and `/home/quan/tmp/oc03-verify-report.md`. Their lane scripts are in `/home/quan/tmp/swarm-oc01/scripts/` and `/home/quan/tmp/swarm-oc03/scripts/`.

## Where you work

- `git -C /home/quan/projects/opencv fetch origin`, then `git -C /home/quan/projects/opencv worktree add --detach /home/quan/tmp/wt-<pr-id>v <head SHA>`.
- Node 26.13.1: put `/home/quan/.local/node/node-v26.13.1-linux-arm64/bin` first on `PATH`. pnpm through `corepack pnpm@12.23.0`.
- Docker: put `/home/quan/tmp/bin` first on `PATH`. Its `docker` wrapper runs `sudo -n -g docker docker`. Never run plain `sudo`.
- Use a compose project name and host ports of your own (for example `-p <pr-id>v`, ports 181xx), so you never collide with another agent's stack.
- Save every screenshot and transcript under `/home/quan/tmp/swarm-<pr-id>/worker-<n>/`.
- The machine is cam, an 8-core arm64 Linux box. At most three heavy jobs run at once across all agents. Run your builds and Docker steps one at a time.

## What you run

1. **Gates lane.** CI state at the head (`gh pr checks <n> -R Rickvu309/opencv`), plus `pnpm install --frozen-lockfile`, lint, typecheck, unit tests and build in your worktree.
2. **The ten live lanes** from the PR's Verify, live block, on the built image per the boot recipe, driven through `agent-browser` for UI lanes (read `agent-browser skills get core --full` first). Each lane ends in pass or fail against its written predicate, with its evidence path. A lane marked `Operator lane.` is listed as the operator's, not run. A failure on trunk behavior in a lane marked `Regression lane against trunk.` is recorded against trunk and does not block.
3. **Parity.** If `origin/parity/boards` exists, diff each UI lane screenshot against the board it names with `tests/parity/diff.mjs` and attach the diff. A human reviews the diff, it does not pass or fail a lane. If the branch is missing, write "boards pending" for that lane's parity.
4. **The perf lane** from the PR's Verify, perf block, exactly as written. Do not soften a probe (for example, read autocannon at its defaults unless the block names other settings).
5. **Two audit lanes** that read the diff and the receipts and distrust the PR body. Run one yourself, focused on correctness. Run the other on a free model, focused on security: check `opencode models` for `opencode/hy4-flash-free` (or another `-free` model), and run it inside the sandbox in `/home/quan/tmp/swarm-oc03/scripts/sbx.sh` with only the diff mounted, no home directory, no Docker socket and no keys. If no free model is listed, run the second audit as a `claude -p --model claude-haiku-5-5` call on the diff alone and record the fallback. Free models never see real user data, `.env` values or keys.

## Judge

Apply the blocking rule to every finding. The verdict is **clean** when nothing blocks. Name each blocker with a reproduction. List non-blocking findings as follow-ups with the PR they belong to.

## Report

Write the full report to `/home/quan/tmp/<pr-id>-verify-report.md`: the verdict and the exact head SHA in the first line, setup, each lane with its predicate, result and evidence path, parity, perf table, both audits, the blocking-rule table, follow-ups, and what you cleaned up. Then `docker compose -p <project> down -v --rmi local` (each stack builds a 1.5 GB image; leaving them filled cam's disk on 2026-12-04) and `git worktree remove` your worktree.

Return only `STATUS: clean|blocked|incomplete at <SHA>. Blockers: <short list or none>. Report: <path>`, under 1,000 characters.
