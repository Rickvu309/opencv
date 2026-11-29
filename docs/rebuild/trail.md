# opencv rebuild trail

This is the decision trail for running `03-build-plan.md` under `autopilot-stack`. It has three parts. **Operator gates** lists every step only the operator can clear, what it needs, and what is already done around it. **Stack** lists each PR with its head and verdict. **Decision log** has one row per decision, append-only.

The goal, as the root restated it on 2026-11-29: run the rebuild plan top to bottom, open OC-01 to OC-18 as ready PRs that each stop at merge-ready with a clean verdict, never merge, never deploy to production, never run OC-19, and stop only at gates the operator must clear, with this file saying what each one needs.

## Operator gates

| Gate | What it needs from the operator | What blocks on it | What is already done |
|---|---|---|---|
| Review gate | Review screenshots and a video in chat, then land the PR | OC-02, OC-04 to OC-18 merge | nothing yet |

## Stack

The operator lands bottom-up. Nothing here is merged by the root or an owner.

| PR | Branch | Base | Head | Verdict |
|---|---|---|---|---|

## Decision log

| ts | phase | decision | why | evidence | result |
|---|---|---|---|---|---|
| 2026-11-29T16:14:48Z | start | root run begins on the /goal command | first run, the log is new | this session e332dbc4 | open |
| 2026-11-29T16:14:48Z | arm | treat the /goal command as the operator's explicit go for the first Arm box | the operator told the root to commit, push and open PRs without asking, which is the go the plan waits for | /goal message 2026-11-29 | go recorded |
| 2026-11-29T16:14:48Z | arm | read the plan, architecture, stack, glossary, autopilot-stack, autopilot-full, swarm, opening-a-pr, prove-it-works and sequence-verifiable-units from the local files | trunk has only an empty commit, so the plan cannot be read from origin/main until the docs PR lands. The docs branch is the program's ledger | docs/rebuild-plan branch | read |
| 2026-11-29T16:14:48Z | arm | keep the docs and this trail on their own PR off main, not under the stack | editing the trail on a stack root would restack every PR above it and restart CI each time | docs/rebuild-plan | decided |
| 2026-11-29T16:14:48Z | stack | make the product stack linear: OC-01, OC-02, OC-03, OC-04, OC-05, OC-18, OC-10, OC-06, OC-07, OC-08, OC-09, then the rest | a GitHub PR has one base. OC-04 needs both OC-02 and OC-03, so OC-03 stacks on OC-02 even though it does not build on it | 03-build-plan.md dependency graph | decided |
| 2026-11-29T16:14:48Z | env | local toolchain: Node 26.13.1 through mise, pnpm 12.23.0 through corepack, colima for the Docker daemon | the Mac had Node 22, pnpm 10 and only the Docker CLI. The plan pins Node 26 and the boot recipe needs docker compose | mise where node@26.13.1 | node ok, colima installing |
| 2026-11-29T16:14:48Z | models | opencode/hy4-flash-free is listed by opencode models, so lanes run on it | routing table in 03-build-plan.md | opencode models output 2026-11-29 | no fallback needed |
| 2026-11-29T16:18:04Z | gate | G2a passes | npm shows 4.0.0 from 2026-09-24 with no deprecated field, and the atlassian.design deprecated labels belong to other components | docs/rebuild/spikes/g2a.md | pass |
