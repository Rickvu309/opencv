# Mac brief

Work the root sends to the operator's MacBook Air (`quans-macbook-air`, Tailscale 100.94.203.60) once a T3 linked environment or SSH is open. The Mac had about 3 GB free on 2026-11-30, so no Docker and no large installs here. Every job is read-mostly and writes results into a fresh clone under `~/OpenCV-mac`, then pushes them to the named branch.

| Job | Clears | What runs on the Mac | Output |
|---|---|---|---|
| 1. Brilliant board export | OC-02 lane 8, the parity baselines for OC-02 lanes 2 and 6 and every later lane | `node tests/parity/export-boards.mjs` from branch `oc-02-design-kit` against `/Users/quanvu/Brilliant/OpenCV/main.bl` | 71 PNGs at 1440x900 (W5.21 at 1280x800), pushed to `parity/boards` |
| 2. G1c rows 1 to 3 | the macOS half of G1c | open https://rickvu309.github.io/opencv/g1cd/ in Safari, Chrome and Firefox on the Mac, press Measure all, copy the results JSON | `spikes/g1cd/out/devices/mac-{safari,chrome,firefox}.json` on `spike/g1cd` |
| 3. G1d rows 7 and 8, Mac side | the Word half of G1d, if Word is installed | open the 30 DOCX files from `spikes/g1cd/out/docx/` in Word and record headings, bullets and right-aligned dates per the checklist | the checklist JSON on `spike/g1cd` |
| 4. G2b proxy on real hardware | extra evidence for G2b (the 2020-laptop clause stays the operator's unless this Mac is a 2020 model) | the G2b frame meter page on Safari and Chrome | JSON on `spike/g2` |

Not for the Mac agent: G1a. Vietnamese typing through a real input method needs a person at the keyboard, because synthetic key events do not drive the IME.
