# G2b and G2c gate report

Goal: decide whether the board's drag library (G2b) and its snap-back rule (G2c) are proven, so OC-06 and OC-07 can start.

Machine: cam, 8-core arm64 Linux, Node 26.13.1, Postgres 17.12 in Docker, Chromium 159.0.8154.6 (Playwright 1.65.1, headless). Fixed seed 20261129. Measured 2026-12-03.

## Rerun

```
bash spikes/g2/scripts/rerun.sh          # Postgres 17 container, bundle size, full G2c suite; removes the container
G2B=1 bash spikes/g2/scripts/rerun.sh    # the same, plus the G2b browser measurements (about 6 minutes)
```

Put Node 26 and `/home/quan/tmp/bin` (the docker wrapper) first on `PATH`. The G2b run writes about 660 MB of raw Chromium traces to `out/g2b/traces/`, which is gitignored and was deleted after this run.

## Results

| Clause | Result | Evidence |
|---|---|---|
| G2c: fixed-seed run of 1,000 sequences never shows a card in a stage the server did not confirm, with the rule the product ships (advance) | **pass** | `out/g2c/summary.txt`, `out/g2c/advance-idle.json`, `out/g2c/advance-busy.json` |
| G2c: the harness catches deliberate bugs | pass, 5 of 5 mutants caught | `out/g2c/mutant-*.txt` |
| G2b: collapsed pills accept drops | pass on cam Chromium, both libraries, 4 of 4 drops in every run | `out/g2b/summary.txt` |
| G2b: chosen library keeps drag frame time p95 under 16 ms on a 2020 laptop | **operator** (not measured here). Cam Chromium proxy: Pragmatic 7.2 to 12.5 ms at 1x; over 16 ms at 4x CPU throttle for both libraries | `out/g2b/summary*.txt` |
| G2b: record the winner | Pragmatic drag and drop 4.0.0 (recommendation, pending the operator's laptop run) | this file |

## G2c snap-back harness

Pass predicate from the plan: "Run the board commands against real Postgres with 0 to 800 ms injected latency and random refetches. Pass when a fixed-seed run of 1,000 command sequences never shows a card in a stage the server did not confirm."

What runs: every command and board read goes through an HTTP server backed by real Postgres 17 (`g2c/src/server.ts`). Each request and response gets 0 to 800 ms of latency from the seeded RNG. 8% of commands fail, 20% of Coach pulses are lost, and window-focus refetches and Coach moves land at random times (`g2c/src/harness.ts`). After every rendered frame, `FrameChecker` (`g2c/src/invariant.ts`) checks each card against the server's version history. A card without a pending move must show a stage the server held at some version at or above the last version that card was shown at. Otherwise the frame counts as `unconfirmed` or `stale-regression`. A card with a pending move must show that move (`overlay-lost`). The default cases run on a simulated clock, so the seed fully fixes the order of events. The `realtime` case really sleeps 0 to 800 ms and runs 100 sequences at once against the same database.

Command: `bash scripts/rerun.sh` (G2c part: `scripts/g2c-all.sh`). Output: `out/g2c/`.

| Case | Rule | Profile | Sequences | Frames | Violating sequences | Expected |
|---|---|---|---|---|---|---|
| literal-busy | literal | busy | 1,000 | 21,174 | 0 | clean |
| literal-idle | literal | idle | 1,000 | 25,115 | **103** (139 stale-regression) | violations |
| advance-busy | advance | busy | 1,000 | 21,174 | 0 | clean |
| advance-idle | advance | idle | 1,000 | 25,114 | **0** | clean |
| advance-idle-realtime | advance | idle, wall clock, concurrency 100 | 300 | 7,579 | 0 | clean |
| mutant-stale-snapshots | advance | idle | 200 | 5,820 | 193 | violations |
| mutant-ignore-pending | advance | idle | 200 | 5,675 | 186 | violations |
| mutant-ignore-version | advance | idle | 200 | 5,048 | 28 | violations |
| mutant-ack-clobbers-pending | advance | idle | 200 | 5,048 | 170 | violations |
| mutant-no-gap-refetch | advance | busy | 1,000 | 21,164 | 4 (5 silent-divergence) | violations |

The suite printed "every case matched its expectation". `vitest` passed 2 of 2 (`out/g2c/vitest.txt`). This run reproduced the earlier run's digests for literal-busy, literal-idle and advance-busy (`684acd5860eb3192`, `08c76434eaf87aba`, `684acd5860eb3192`), so the seeded run is deterministic.

### The rule the product must ship: advance `lastAcked`

- **Literal** is `decideSnapshot` as `02-architecture.md` words it. A snapshot applies when its version is at least the last acknowledged version and no command is pending, and `lastAcked` moves only on acknowledgements.
- **Advance** is the same check, but applying a snapshot also raises the floor: `lastAcked = max(lastAcked, snapshot.version)`.

On the idle profile, the literal rule let 103 of 1,000 sequences move a card back to a stage the server had already left. The cause is two refetches that cross in flight while the client is idle. The newer one applies first, then the older one still passes "version >= lastAcked" because no ack raised the floor. `g2c/test/snapshot.test.ts` reproduces this in a few lines. The busy profile hides the bug: there, literal and advance produce the same digest, because frequent acks keep raising the floor. The advance rule had 0 violations on both profiles and on the wall-clock run.

For the root to decide: the "Client state and the snap-back rule" section of `02-architecture.md` should say that the floor is the highest version the client has applied, whether from an acknowledgement or a snapshot, not "the last acknowledged version". OC-07's `snapback.test.ts` should replay this harness with the advance rule.

Caveat: `mutant-no-gap-refetch` was caught in only 4 of 1,000 sequences. The harness does detect a missing refetch after an ack whose `prev` shows a gap, but weakly. The suite does not exercise the W5.18 draft overlay for Applied.

## G2b drag feel

Pass predicate from the plan: "Build one six-column board with 500 cards twice, once on Pragmatic 4.0.0 and once on `@dnd-kit/react` 0.5.3. Pass when the chosen library keeps drag frame time p95 under 16 ms on a 2020 laptop and collapsed pills accept drops. Record the winner."

**Every number below is a cam Chromium proxy**: headless Chromium 159 on an arm64 server at 1440x900 @2x, with CDP CPU throttling as the slow-machine stand-in. None of it is the 2020-laptop clause, which stays the operator's.

Rerun on the committed code (the build hash `index-BNHfRnXA.js` equals `g2b/dist` and the hosted page). Command: `G2B=1 bash scripts/rerun.sh` (G2b part: `scripts/g2b-all.sh`). Two rounds, two 4-second drags per run. Summary: `out/g2b/summary.txt`, per-run JSON: `out/g2b/results.json`.

- **Work p95**: the in-page meter (`g2b/src/meter.ts`) measures script and input work per animation frame during a drag.
- **Trace busy p95**: main-thread busy time per 16.67 ms slot, from a Chromium trace. It caps at the slot length, so 16.67 means the main thread was saturated.
- **Long frames**: count of long animation frames, with the longest in brackets.

| Library | Layout | Throttle | Work p95 (round 1 / 2) | Trace busy p95 | Long frames (max ms) | Drops |
|---|---|---|---|---|---|---|
| Pragmatic | six | 1x | 12.5 / 9.0 ms | 9.28 / 8.36 | 0, 0 | 4/4 |
| dnd-kit | six | 1x | 17.2 / 16.6 ms | 8.06 / 9.32 | 1 (113), 1 (105) | 4/4 |
| Pragmatic | pills | 1x | 7.2 / 7.9 ms | 7.71 / 7.29 | 0, 0 | 4/4 |
| dnd-kit | pills | 1x | 14.0 / 13.7 ms | 8.44 / 7.91 | 1 (80), 1 (83) | 4/4 |
| Pragmatic | six | 4x | 44.2 / 44.9 ms | 16.65 / 16.67 | 1 (55), 1 (69) | 4/4 |
| dnd-kit | six | 4x | 24.9 / 25.0 ms | 16.67 / 16.67 | 6 (431), 6 (431) | 4/4 |
| Pragmatic | pills | 4x | 34.9 / 34.5 ms | 16.65 / 16.65 | 0, 0 | 4/4 |
| dnd-kit | pills | 4x | 24.6 / 24.0 ms | 16.67 / 16.67 | 4 (323), 4 (323) | 4/4 |

Variants, one round each, from the same script:

- **Overlay highlight** (`?hl=overlay`, `out/g2b/summary-overlay.txt`): the hovered column fades in an `::after` overlay through `opacity` instead of repainting its outline and background. Pragmatic six at 4x drops to 18.5 ms work p95 (pills 24.9), and dnd-kit stays at 25.4 (pills 24.9). At 1x, Pragmatic reads 6.1 ms and 5.4 ms, dnd-kit 10.3 ms and 10.1 ms.
- **Auto-scroll off** (`?autoscroll=0`, Pragmatic only, `out/g2b/summary-noautoscroll.txt`): 43.3 ms six and 32.7 ms pills at 4x, the same as with auto-scroll on. Auto-scroll is not the cost.

Bundle (`scripts/g2b-bundle.sh`, `out/g2b/bundle.txt`): the imports each board uses, minified, with React external. Pragmatic with auto-scroll is 9.6 KB gzip. dnd-kit is 34.4 KB gzip.

The earlier stopped run (`/home/quan/tmp/g2b-run.log`, not committed) used an older build (`index-BKJJwzFj.js`, before the overlay CSS). Its numbers agree with this rerun within run-to-run noise.

### Winner: Pragmatic drag and drop 4.0.0

- **Frame time at 1x (proxy):** Pragmatic stays under 16 ms in every run. dnd-kit goes over 16 ms in the six-column layout in both rounds.
- **Long frames:** Pragmatic has at most 3 long frames per run across all variants, the longest 100 ms. dnd-kit has 4 to 6 per run, up to 431 to 446 ms. These are the hitches a person feels as a stuck drag. The average-frame numbers hide them.
- **Pills:** both libraries accept drops on collapsed pills (4/4 in every run).
- **Bundle:** Pragmatic is 3.6 times smaller.
- **At 4x throttle,** dnd-kit's work p95 is lower than Pragmatic's with the default outline highlight. The cost of Pragmatic's highlight was repaint, not the library: the overlay highlight cuts Pragmatic six from about 44 ms to 18.5 ms, below dnd-kit's 25 ms. **Product requirement:** OC-07 draws the hovered column and the solid pill with an opacity-only overlay, not by repainting the column.
- **Neither library is under 16 ms at 4x** on this proxy, and trace busy is saturated for both. Whether a 2020 laptop is closer to cam's 1x or its 4x is the operator's measurement.

This matches the architecture's existing choice (`02-architecture.md`, "Drag and the keyboard path"), so OC-07 needs no change unless the operator's run flips it.

## Operator steps: the 2020 laptop

Hosted page: https://rickvu309.github.io/opencv/g2/. It serves the committed `spikes/g2/g2b/dist` build (`index-BNHfRnXA.js`).

1. On the 2020 laptop, plug in power and close other apps. Use Chrome or Edge, current stable, not in a VM. Set the window to roughly 1440 px wide.
2. Open these four URLs one at a time:
   - `https://rickvu309.github.io/opencv/g2/?lib=pragmatic&layout=six&cards=500`
   - `https://rickvu309.github.io/opencv/g2/?lib=pragmatic&layout=pills&cards=500`
   - `https://rickvu309.github.io/opencv/g2/?lib=dndkit&layout=six&cards=500`
   - `https://rickvu309.github.io/opencv/g2/?lib=dndkit&layout=pills&cards=500`

   Add `&hl=overlay` to the two Pragmatic URLs for a second pair. That is the highlight OC-07 would ship.
3. On each page, click "Start 10 s measurement". Keep dragging cards slowly across columns until the timer ends. On the pills pages, drop at least one card on each collapsed pill and check that it lands there.
4. Read the result line ("frame work p95 under 16 ms" or "at or over 16 ms", plus the long-frame count). Click "Copy JSON" and paste each result into the G2b issue or a file next to this report.
5. Pass: the chosen library (Pragmatic, ideally with `hl=overlay`) shows work p95 under 16 ms on both layouts, and every pill drop lands. If Pragmatic fails and dnd-kit passes on the same laptop, the winner flips.

Total time: about 5 minutes.

## Not measured here

- The 2020-laptop frame time (operator).
- Real Safari and Firefox drag behavior.
- Touch, where the Move to sheet is the primary path and drag is not.
- Screen-reader announcements.
