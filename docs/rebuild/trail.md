# opencv rebuild trail

This is the decision trail for running `03-build-plan.md` under `autopilot-stack`. It has three parts. **Operator gates** lists every step only the operator can clear, what it needs, and what is already done around it. **Stack** lists each PR with its head and verdict. **Decision log** has one row per decision, append-only.

The goal, as the root restated it on 2026-11-29: run the rebuild plan top to bottom, open OC-01 to OC-18 as ready PRs that each stop at merge-ready with a clean verdict, never merge, never deploy to production, never run OC-19, and stop only at gates the operator must clear, with this file saying what each one needs.

## Operator gates

| Gate | What it needs from the operator | What blocks on it | What is already done |
|---|---|---|---|
| Disk space on the local Mac | About 15 GB free. On 2026-11-30 the data volume had 1.1 GB free of 228 GB, and three spikes stopped on ENOSPC. The operator is moving the run to the cloud, which clears this | Docker, so every live lane, G2c, the image build and the lanes' compose stack | The root deleted only its own failed colima VM (1.6 GB). No operator file was deleted |
| Docker on the cloud box | `sudo apt install docker.io docker-compose-v2 uidmap` (sudo needs a password here, and rootless Docker needs `newuidmap`) | The boot recipe's `docker compose` for the ten live lanes and the perf lane, image size and boot time. Until then CI's `playwright against built image` job is the only image proof, and lanes can run natively on the built app with `agent-browser` where the PR does not need Postgres 17 | OC-01 CI is green on 9de60093d, 9 of 9 checks |
| G1a. Vietnamese input | Run rows 1, 2, 4, 5, 7 and 8 of [spikes/g1a-checklist.md](spikes/g1a-checklist.md) on the Mac, the Windows PC, an iPhone and two Android phones, at https://rickvu309.github.io/opencv/g1/, and paste each row's Copy results JSON back | OC-11, so OC-12, OC-14, OC-15, OC-16 and OC-17 | Sheet built and hosted. Synthetic proxy passed 24 of 24 (does not count). G1b passed. See [spikes/g1.md](spikes/g1.md) |
| G1e, phone half | Run the sheet's keystroke probe on a mid-range Android phone, per the checklist | OC-11 | Chrome half passed on Chromium 159 at 4x throttle |
| G1c and G1d, device half | Real Safari, Windows Chrome and Edge, iOS Safari, and the DOCX in Word and Google Docs | OC-12 | Spike in progress on `spike/g1cd`. Corpus of 30 CVs and server verdicts done. PDF page count equals the server verdict in 30 of 30 |
| G2b, real laptop | Run the board page's frame meter on a 2020 laptop | the G2b box (OC-07 can start on the 4x-throttle proxy) | Spike code started on `spike/g2`, not yet run |
| Anthropic API key | Cleared on 2026-11-30: the operator created a key and gave it through the secret card | nothing. G3 and G1f are running | The key is checked against `/v1/models` (200) and lives only in a private userdata file, never in the repo |
| Railway and Neon | A Railway login and a Neon API key, then a staging service (deploys every merge to `main`), a production service (deploys from `v*` tags, which the operator pushes), and per-PR previews with a Neon branch and a mock OIDC provider | OC-01 lane 8 (preview), OC-04 lane 9, OC-13 real-model perf, OC-17, OC-18 lane 5 | OC-01 ships `railway.json` and a tag-only release workflow that moves a `production` branch. No workflow needs secrets |
| Terms and Privacy text | The legal text for `/terms` and `/privacy` | OC-18, whose build fails while either page is empty | nothing |
| The 7 stories | Confirm each person is real and agreed to be shown | OC-18 shows them only when marked `keep` | nothing |
| Review gate | Review screenshots and a video in chat, then land the PR | OC-02, OC-04 to OC-18 merge | nothing yet |

## Where the run stands (2026-11-30, handed to the cloud)

**The local run is stopped at an operator gate.** On 2026-11-30 the operator moved this run to the cloud and asked for everything committed and the local worktrees removed. The local Mac also cannot run Docker, because its disk has about 3 GB free. Pushing more work from this Mac would make a second writer on the branches the cloud run now owns. Only the operator can clear this gate: either the cloud run picks up from this file, or the operator tells this session to resume and frees about 15 GB of disk.

- **Docs PR.** https://github.com/Rickvu309/opencv/pull/2350, branch `docs/rebuild-plan`. This file, the plan with checked boxes, the briefs in `briefs/`, and the gate reports in `spikes/`.
- **OC-01.** https://github.com/Rickvu309/opencv/pull/2351, branch `oc-01-scaffold`, head `63d23198`. Code, unit tests, CI and deploy config are committed. Not code-ready: the owner never ran the Docker build, the image size and boot time, or Playwright against the image, because the Mac's Docker had no disk. CI on the PR is the first real run of those. Next: an owner fixes CI to green, measures the image (1.6 GB budget) and boot time, then the root runs the ten live lanes and the perf lane.
- **spike/g1.** Done except the operator rows. See the gates table.
- **spike/g1cd.** Work in progress, head `e8540220`. Done: corpus, print builder, fonts, server verdicts (`out/server-verdicts.json`). Left: the three-engine measurement and comparison, all of G1d, the operator checklist, `REPORT.md`, a rerun script. LibreOffice must be installed for the DOCX check.
- **spike/g2.** Work in progress, head `fae3dd3f`. Done: `decideSnapshot`, the server, the client model, the harness, all unrun. Left: G2b board on both libraries and its measurement, running G2c on Postgres 17, the report. Open question from the agent: the literal snapshot rule lets two out-of-order refetches regress the board, so its client advances `lastAcked` to each applied snapshot's version. The harness must run the literal rule first to show it.
- **spike/g4.** Work in progress, head `d88fe8de`. Done: candidate links for TopCV and ITviec, and proof that `claude -p --model claude-haiku-5-5 --json-schema` works. Left: everything else. Headless browsers get Cloudflare blocks on TopCV and ITviec and a 403 on VietnamWorks. A headed browser loads them at a slow pace. LinkedIn search needs a login, its public `/jobs/view/` pages do not.
- **Not started.** G1f and G3 (no API key). OC-02 onward (they stack on OC-01).

## Stack

The operator lands bottom-up. Nothing here is merged by the root or an owner.

| PR | Branch | Base | Head | Verdict |
|---|---|---|---|---|
| docs | `docs/rebuild-plan` | `main` | see the PR | docs only, no verdict needed |
| OC-01 [#2351](https://github.com/Rickvu309/opencv/pull/2351) | `oc-01-scaffold` | `main` | `63d23198` | not yet verified |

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
| 2026-11-29T17:30:34Z | spawn | ran the OC-01 owner and four spike agents (G1abe, G1cd, G2bc, G4) at once on sonnet | spikes and OC-01 do not depend on each other, and the routing table puts builders on sonnet | agent ids a82c984d, a0f61e88, a9ab249b, aa6ff1a4, a2003f43 | G1 done, three stopped on ENOSPC |
| 2026-11-29T17:30:34Z | gate | G1b passes. The root reran the property test and matched every count | prove-it-works: a gate result is not trusted from the agent's summary | spike/g1 061125401539, npm run test:g1b, failedClauses {} | pass |
| 2026-11-29T17:30:34Z | gate | adopt the G1 spike's nine editor rules as defaults, including a document-level NFC check in place of the per-step refusal | each one came from a measured failure or a missing library feature, and each is reversible by the operator | docs/rebuild/spikes/g1.md | defaults recorded |
| 2026-11-29T17:30:34Z | gate | G1e Chrome half passes on Chromium 159, phone half stays with the operator | the plan needs a mid-range Android phone, which only the operator has | docs/rebuild/spikes/g1.md, out/g1e-results.json | partial |
| 2026-11-29T17:30:34Z | host | host the G1 sheet on GitHub Pages from a new gh-pages branch | G1a needs a public URL the operator's phones can open, and Railway was not logged in | https://rickvu309.github.io/opencv/g1/ returned 200, gh-pages 664b2a6c, the activity log shows a branch creation | hosted |
| 2026-11-29T17:30:34Z | secrets | the operator declined the secret card for the Anthropic, Railway and Neon keys | the operator's choice. They asked the root to read the key from the airdesign Railway project instead | request_secret status declined | G3 open |
| 2026-11-29T17:30:34Z | secrets | started railway login --browserless and showed the operator the activation link | the CLI's saved login had expired, so it could not read the airdesign variables | railway whoami: Unauthorized | waiting on the operator |
| 2026-11-29T17:30:34Z | disk | stopped all Docker work and deleted only the root's own failed colima VM | the data volume had 1.1 GB free, which is the operator's data, so the root freed nothing else | df -h /System/Volumes/Data, colima delete | 3.3 GB free |
| 2026-11-29T17:30:34Z | handoff | commit and push every branch, open the OC-01 PR so CI builds the image, write the resume notes, remove local worktrees | the operator is moving the run to the cloud and asked for everything committed and the worktrees cleaned | PR 2351, spike/g1cd e8540220, spike/g2 fae3dd3f, spike/g4 d88fe8de | handed off |
| 2026-11-29T17:31:22Z | ci | OC-01 CI: lint, format, typecheck, vitest and build pass. The docker build and the Playwright job fail | the Dockerfile's Node install step dies in tar -xJf, most likely because the Playwright base image has no xz-utils. That is a guess the next owner must confirm | Actions run 46289856944 job 141430773629 | next fix for the cloud owner |
| 2026-11-29T17:36:57Z | stop | stop the local run at the handoff gate and write no more to the product or spike branches | the operator moved the run to the cloud. A second writer from this Mac would collide with it, and the disk cannot run Docker | operator message 2026-11-30, df shows 3.4 GB free | stopped at operator gate |
| 2026-11-30T00:00:00Z | resume | the cloud run picks up from this file on a Linux box with 57 GB free and no Docker. CI is the proof for image work | the Mac gate (disk) no longer applies here | df -h | resumed |
| 2026-11-30T00:00:00Z | ci | confirmed the OC-01 docker failure is the missing `xz` (`tar (child): xz: Cannot exec`). Switched the Node download to `.tar.gz` | the guess in the earlier row was right. The tar.gz needs no extra package | Actions run 46289856944, OC-01 commit 9de60093d | pushed, waiting on CI |
| 2026-11-30T00:10:00Z | models | PR owners run on claude-opus-5-5, not sonnet as the plan's routing table says | the operator's AGENTS.md (2026-11-03) bans sonnet and names opus for writing code. It is the newer, stricter rule | ~/AGENTS.md Cost and delegation | deviation recorded |
| 2026-11-30T00:10:00Z | spawn | started OC-02 (branch oc-02-design-kit) and OC-03 (branch oc-03-commands) owners, both based on oc-01-scaffold | the plan says they are independent and start after OC-01. Stacking order is fixed at merge prep | delegate_task, reports to ~/tmp/oc02-report.md and ~/tmp/oc03-report.md | running |
| 2026-11-30T00:20:00Z | ci | OC-01 CI green at 9de60093d: lint, format, typecheck, vitest, build, docker build, playwright against built image, CodeQL x2 | the xz fix worked | gh pr checks 2351 | OC-01 code-ready, live and perf lanes wait on the Docker gate |
| 2026-11-30T00:50:00Z | docker | the operator approved sudo. Docker 29.1.3 runs through `sudo -g docker` with a wrapper at ~/tmp/bin/docker. The password came through the secret card and lives only in the userdata secrets file | `usermod` needs a new login, so the wrapper is the fastest route | docker info prints 29.1.3 | Docker gate cleared |
| 2026-11-30T00:50:00Z | live | OC-01 at 9de60093d: `/health` ok, `/` 200 html, `/nope` 404 html, `/api/nope` 404 json. Cold boot about 8.9 s over three runs. Image 3.92 GB | the plan's rule fails the PR above 1.6 GB. The Playwright base ships three browsers and the app needs one | docker compose up --build --wait, docker images | perf FAIL on image size, fix owner spawned |
| 2026-11-30T01:20:00Z | operator | the operator allowed redesigning CI to fit the plan and spawning more agents | operator message | chat | scope widened |
| 2026-11-30T01:20:00Z | spawn | resumed the G2b/G2c, G4 and G1c/G1d spikes on claude-opus-5-5, with the OC-01 fix, OC-02 and OC-03 owners still running | the spikes block OC-06, OC-07, OC-08 and OC-12 and need no product code. Docker now works, so G2c and LibreOffice can run | delegate_task, reports in ~/tmp/*-report.md | running |
| 2026-11-30T01:30:00Z | secrets | the operator created a Claude API key for opencv. Spawned the G3 and G1f spike with a US$10 cap and synthetic data only | G3 blocks OC-13 to OC-17 | GET /v1/models returned 200 and lists Haiku, Sonnet and Opus 5.5 | key gate cleared, spike running |
