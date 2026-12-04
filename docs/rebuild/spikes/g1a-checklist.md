# G1a and G1e operator checklist

You run this on real hardware. Playwright cannot stand in for an input method, so the gate rows below are yours. Everything is set up so one combination takes about 6 minutes.

The page is `spikes/g1/dist/`, hosted by the root on GitHub Pages. Open the hosted URL at **https://rickvu309.github.io/opencv/g1/**. On a phone, open the same URL in the browser named in the row.

## What the page is

One A4 sheet, the CV schema, one pending Coach change ("three" struck in red, "3" underlined in green), and a results panel under the sheet. A simulated server lands a remote step every 3 seconds, in another block or in the block you are typing in. It holds the step while a composition is live and for one frame after a Backspace.

The four test blocks are in the last section, **IME scripts**, and are marked A, B, C and D on the sheet.

## Gate rows

| Row | Gate | Device                                         | Input method and setting                                                                          | Browsers                                                                             | Combinations to record       |
| --- | ---- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------- |
| 1   | yes  | Your Mac                                       | macOS built-in Telex, VNI, Simple Telex                                                           | Safari, Chrome, Firefox                                                              | 3 methods x 3 browsers = 9   |
| 2   | yes  | Your Mac (grant Accessibility permission)      | OpenKey in backspace mode; OpenKey with "send per keystroke"; GoTiengViet. Type the Telex strings | Safari, Chrome                                                                       | 3 settings x 2 browsers = 6  |
| 4   | yes  | Windows 11 PC. Highest priority                | Unikey 4.6, Telex and VNI, each with "Unicode dựng sẵn" and with "Unicode tổ hợp"                 | Chrome, Edge, Firefox                                                                | 4 settings x 3 browsers = 12 |
| 5   | yes  | Windows 11 PC                                  | EVKey default; EVKey with "Use clipboard to send key". Type the Telex strings                     | Chrome, Edge                                                                         | 2 settings x 2 browsers = 4  |
| 7   | yes  | iPhone, autocorrect on                         | Apple Vietnamese Telex keyboard; Apple Vietnamese VNI keyboard                                    | Safari; one in-app webview (open the link from a Zalo or Messenger chat to yourself) | 2 x 2 = 4                    |
| 8   | yes  | Android. Pixel-class phone and a Samsung phone | Gboard Telex, Laban Key (Pixel-class); Samsung Keyboard Telex (Samsung)                           | Chrome; one in-app webview                                                           | 3 x 2 = 6                    |

Rows 3, 6, 9 and 10 are not part of G1a. Row 3 and row 6 belong to the Paper PR (OC-14), and rows 9 and 10 are low priority.

Start with row 4, Unikey Telex "dựng sẵn" in Chrome. It is the most likely failure and the one students use most.

## One combination, step by step

1. Open the page. Under **Record this row**, pick the **Row**, type the **Input method** and its setting (for example `Unikey 4.6 Telex, tổ hợp`), and type the **Device and browser** (for example `Windows 11 laptop, Chrome 142`).
2. Switch to the input method and setting in the row. Do not switch it again until the combination is done.
3. Press **Reset scripts**. Under **Setup**, set **Remote step** to `off`.
4. For each script A, B, C and D, in that order:
   1. Press the script's button (**Go to A**, **Caret after Tuấ**, **Go to C**, **Select Bách khoa**).
   2. Type exactly the keys on the card. Use the Telex line for Telex and the VNI line for VNI. Do not correct typos. If you make one, press **Reset scripts** and start the script again.
   3. Wait one second. Read the card. `stored` must equal `expected` and show the check mark.
   4. Press **Record** on the card. The line next to it shows `off`, `other` and `same` as each one is recorded.
5. Press **Reset scripts**. Set **Remote step** to `other`. Repeat step 4. A step lands in another block every 3 seconds while you type, so the caret must not move. Keep typing for the full script.
6. Press **Reset scripts**. Set **Remote step** to `same`. Repeat step 4. The step lands in the block you are typing in (at its start). It must wait until the word is finished, then land without moving your caret.
7. Ctrl+Z test (Cmd+Z on a Mac, the **Undo once** button on a phone). Press **Reset scripts**, go to block A, type the whole script A line, wait one second, then press Ctrl+Z four times. After each press, read the **Ctrl+Z test** card. Each must say `ONE WORD`, and the Coach marks count must not drop (the pending change in the Experience bullet must still show "three" struck and "3" underlined).
8. On a desktop with a candidate or composition window, look at where it sits while you type script A. Set **Candidate window sat at the caret** to `pass` or `fail`. Choose `n/a` if the input method shows none (macOS Telex and most phone keyboards show only underlined text).
9. Press **Copy results**. If copying is blocked, long-press the text box under the button, choose select all, and copy. Paste it into a file named `spikes/g1/out/ime/row<ROW>-<short name>.json` (for example `row4-unikey-telex-dungsan-chrome.json`), or send it in the thread.

## Pass and fail per combination

The page computes the result and puts it in the JSON as `verdict.result`, with the reason in `verdict.bad` and what is still missing in `verdict.missing`. A combination passes when `verdict.result` is `pass`:

- All 12 records exist (A to D, each at `off`, `other` and `same`).
- Every record has `match: true`. This means zero lost, doubled or misplaced characters in the stored text, and no stray characters.
- Every record has `nfc: true` and `nbsp: 0`. The stored text is NFC and has no U+00A0.
- Every record has `jumpsDuring: 0`. The caret never moved when a remote step landed.
- At least one undo test has `oneWord: true`, and no undo test lowered the Coach mark count.
- `candidateWindowAtCaret` is `pass` or `n/a`.

`inputMethod`, `deviceAndBrowser` and `row` in the JSON must be filled, or the file cannot be matched to a row.

A **row passes** when every combination in the table passes. G1a passes when rows 1, 2, 4, 5, 7 and 8 all pass.

`nfcFold` in the JSON counts how many times your input method produced text that was not NFC or contained U+00A0 and the page folded it. A non-zero count is not a failure by itself, since the stored text is clean. Write it down in the notes, because it tells us the input method needs the normalization step.

## When a combination fails

1. Write what you saw in **Notes** (which script, which key, what appeared).
2. Press **Copy results** anyway, so the failure is on file.
3. Open **Bare contenteditable** (link under **Setup**) and repeat the failing script in the same input method and browser. Copy those results too. If bare fails as well, the input method and browser fail without our editor, and that tells us the cause is not Tiptap. If bare passes, the failure is in the editor, and that is a G1a failure to diagnose.

Do not retry a failing combination until it passes. Record the first honest run.

## G1e on a phone: keystroke cost

Pass: keydown to next frame p95 under 16 ms on a mid-range Android phone, and within 2 ms of the bare contenteditable measured the same way. Use a phone you would call mid-range (about a US$250 handset, a Snapdragon 6-series or MediaTek Helio class chip). Charge it, switch off battery saver, close other apps, and use Chrome.

1. Open `<URL>?mode=editor&tick=off&fill=2&zoom=100`. This loads the sheet with a two-page-long CV and no remote steps.
2. Press **Reset scripts**, then **Go to A**. Press **Reset probe**.
3. Type about 200 characters at your normal speed. Letters and spaces. A real typing burst, not one finger tap per second.
4. Read **Keydown to next frame p50** and **p95**, and **Keystrokes timed**. Write down the three numbers, then press **Copy results** and keep the JSON. The `probe` object has the same numbers and the raw samples.
5. Open `<URL>?mode=bare&tick=off&fill=2&zoom=100`. Repeat steps 2 to 4 with the same typing speed and the same keyboard.
6. Do the pair three times, alternating editor and bare, and keep every JSON. The p95 of 200 samples is noisy, and three pairs show how much.
7. Record: editor p95, bare p95, and the difference. G1e passes on the phone when editor p95 is under 16 ms and the difference is 2 ms or less in all three pairs.

On a phone the probe also counts a keystroke from `beforeinput` when the keyboard sends no keydown. The line `Probe sources` in the panel shows how many came from each. If keydown is 0, write that down.

The desktop Chromium measurement at 4x CPU throttle is already in `spikes/g1/out/g1e-results.json` and `REPORT.md`. It does not replace the phone.

## Zoom

On a phone the sheet is scaled to fit the screen with CSS zoom. If the caret or the candidate window looks misplaced, open the page with `&zoom=100` (or tap the zoom link under **Setup**) and repeat the script. Note which zoom you used.

## What Playwright already covered

`spikes/g1/out/g1a-proxy.json` holds a synthetic run in Chromium: key events that mimic Unikey (type, Backspace, retype) and CDP composition events. It is a **proxy and does not count** for any row.
