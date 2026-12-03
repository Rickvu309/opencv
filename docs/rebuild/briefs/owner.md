# PR owner brief

Read /home/quan/.claude/skills/poteto-mode/worker.md before anything else.

Every PR owner in the opencv rebuild reads this file first, then the PR-specific brief the root gives it.

## The goal

The operator wants opencv rebuilt from `docs/rebuild/03-build-plan.md`. Each PR (OC-01 to OC-18) is built, verified, and stopped at merge-ready with a clean verdict. Nobody merges and nobody deploys to production. The operator lands the stack bottom-up.

## Read first

1. `/home/quan/.claude/skills/poteto-mode/SKILL.md` in full, including its Principles section.
2. `GLOSSARY.md`. Use its words in code, copy, tests and commit messages. Never use an `_Avoid_` word in product copy.
3. `docs/rebuild/01-tech-stack.md` and `docs/rebuild/02-architecture.md`.
4. Your PR's section in `docs/rebuild/03-build-plan.md`, plus "PR mechanics, for every PR" and "Hold the file boundaries".
5. The research files Appendix D names for your PR.

The docs live on branch `docs/rebuild-plan`. Read them from `/home/quan/projects/opencv` (that checkout stays on the docs branch). Do not edit that checkout.

## Where you work

- Create your own worktree: `git -C /home/quan/projects/opencv worktree add /home/quan/tmp/wt-<pr-id> -b <branch> origin/<base-branch>`. Run `git fetch origin` first.
- Toolchain: Node 26.13.1 is at `/home/quan/.local/node/node-v26.13.1-linux-arm64/bin`. Put it first on `PATH` in every shell command. pnpm comes from corepack with the exact version in `packageManager`.
- Docker: put `/home/quan/tmp/bin` first on `PATH`. Its `docker` wrapper runs `sudo -n -g docker docker`, with `docker compose` included. Never run plain `sudo`.

## What you deliver

1. Every **Files** and **Build** box of your PR's section, built as the plan says. Where the plan is wrong or impossible, choose the closest faithful option and write it down in your report under "Deviations" with the reason.
2. The **Verify, unit** tests, passing.
3. The repo's lint, typecheck, unit tests and build, green on your committed head.
4. Small ordered commits with Conventional Commit titles (`feat(apply): ...`).
5. A pushed branch and an open, ready (never draft) PR against your base branch: `gh pr create -R Rickvu309/opencv --base <base-branch> --head <branch>`. Write the body per `/home/quan/.claude/skills/poteto-mode/playbooks/opening-a-pr.md`: `## Why` opens with the operator's goal in one sentence, then What changed, Scope, Blast Radius, Verification.
6. Before the code-ready push, reread your whole diff and cut AI slop and comments that only narrate. Keep a comment only for a non-obvious why.
7. After pushing, wait for GitHub Actions on your head (`gh pr checks <n> -R Rickvu309/opencv --watch` is fine inside your own run) and fix what fails until green.

You do not run the live or perf lanes. The root runs them on your head and sends findings to a fresh owner.

## Rules

- Pin every dependency to the exact version in `01-tech-stack.md`. Check that the version exists with `npm view <pkg>@<version> version`. If it does not exist, use the nearest existing release and record it.
- Never add a file outside your PR's file list without a reason in your report.
- Free models and logs never see secrets. Never commit `.env`, keys or tokens.
- Never merge. Never push to `main`. Never force-push a branch you did not create. Force-push your own branch only with `--force-with-lease`.
- Do not touch `docs/rebuild/` on the docs branch. The root owns it.

## Report

Return, in this order: the PR URL, the head SHA, CI state at that head, every box of your PR's Files, Build, You see and Verify, unit sections with its evidence (file path, test command and its result line), deviations with reasons, and anything the root must decide.

The machine is cam, an 8-core arm64 Linux box. At most three heavy jobs (installs, builds, Docker, test runs) run at once across all agents, so run your heavy commands one at a time. Write your full report to `/home/quan/tmp/<pr-id>-report.md` and return only a STATUS line, the PR URL, the head SHA and that path, under 1,000 characters.

When you clean up, remove your compose stack with `docker compose -p <project> down -v --rmi local`, so the image it built does not stay on cam's disk.
