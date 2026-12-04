# G1c and G1d. Fit parity and export quality

Branch `spike/g1cd`, head `1d962f92e74d6c0d8cbe18b7adfbfb2f6c2b3e2c`. Spike files are under `spikes/g1cd/` on that branch, and the paths below are relative to it. Rerun every measurement with `cd spikes/g1cd && node scripts/run-all.mjs` on Node 24 or later with Docker. The script runs `npm ci` if needed, builds `g1cd-tools:1` from `docker/Dockerfile` (the Playwright 1.65.1 noble image plus poppler-utils, LibreOffice Writer and pdfminer.six 20250506), and runs every step inside it as your own user. It ends by printing `out/gate.json`. The device sheet is at https://rickvu309.github.io/opencv/g1cd/ (branch `gh-pages`, folder `g1cd/`).

Pins: Playwright 1.65.1 (Chromium 159.0.8154.6, Firefox 159.0, WebKit 27.2), `docx` 9.16.2, `pdfjs-dist` 6.5.438, `@fontsource/inter` and `@fontsource/be-vietnam-pro` 5.3.0, poppler 24.02.0, LibreOffice 24.2.7.2, pdfminer.six 20250506. The machine is Linux arm64. Every engine number below is a Linux headless proxy. None of it stands in for macOS, Windows or iOS.

| Gate                | Result                                                                                                                                                                                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1c. Fit parity     | **Open, operator.** PDF page count equals the server verdict 30 of 30 (pass). The Linux proxies of all three engines agree 30 of 30 with zero height difference. Real Safari, Chrome and Firefox on macOS, Chrome and Edge on Windows and iOS Safari are the operator's                                                                                      |
| G1d. Export quality | **Fail on the current template.** Fonts, NFC, links and the LibreOffice DOCX pass 30 of 30. Reading order fails in `pdftotext` (19 of 30), `pdf.js` (22 of 30) and pdfminer.six (19 of 30). A measured template change passes all three 30 of 30 but moves dates off the right edge, which the design spec asks for. Word and Google Docs are the operator's |

## The corpus

`corpus/corpus.json`, 30 CVs: 15 Vietnamese and 15 English, 15 in Inter and 15 in Be Vietnam Pro, with links, bullets, en dashes and dates. `scripts/gen-corpus.mjs` built it. 10 are `fit`, 10 `over` and 10 `near`. Each `near` CV sits within two lines of the bottom on the server: distances from the limit are -46, -10, 0, +4, +20, -26, -4, 0, +11 and +46 px, at line heights of 20 to 26 px (`out/server-verdicts.json`). 7 of the 30 sit inside the 20 px band.

## G1c

Predicate: "Measure in Chrome, Safari and Firefox on macOS, Chrome and Edge on Windows, and iOS Safari, against server Playwright PDF page count. Pass when verdicts agree 100% outside a band of at most one line (20 px) and PDF page count equals the server verdict 100%."

| Clause                                                     | Result                                                                                                                           | Command                                            | Evidence                                                    |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------- |
| PDF page count equals the server verdict                   | **pass, 30 of 30.** Chromium print height equals screen height 30 of 30                                                          | `node scripts/run-all.mjs` (step `measure-server`) | `out/server-verdicts.json`, `out/pdf/`                      |
| Chrome on macOS                                            | **operator**                                                                                                                     | the device sheet                                   | `out/devices/` (empty)                                      |
| Safari on macOS                                            | **operator**                                                                                                                     | the device sheet                                   | `out/devices/` (empty)                                      |
| Firefox on macOS                                           | **operator**                                                                                                                     | the device sheet                                   | `out/devices/` (empty)                                      |
| Chrome on Windows                                          | **operator**                                                                                                                     | the device sheet                                   | `out/devices/` (empty)                                      |
| Edge on Windows                                            | **operator**                                                                                                                     | the device sheet                                   | `out/devices/` (empty)                                      |
| iOS Safari                                                 | **operator**                                                                                                                     | the device sheet                                   | `out/devices/` (empty)                                      |
| Proxy: Chromium 159 on Linux with the server's launch flag | agree 30 of 30, height identical 30 of 30                                                                                        | step `measure-engines`, then `compare`             | `out/engines/chromium-linux-proxy.json`, `out/compare.json` |
| Proxy: Firefox 159 on Linux                                | agree 30 of 30, height identical 30 of 30                                                                                        | same                                               | `out/engines/firefox-linux-proxy.json`                      |
| Proxy: WebKit 27.2 on Linux                                | agree 30 of 30, height identical 30 of 30                                                                                        | same                                               | `out/engines/webkit-linux-proxy.json`                       |
| Proxy: Chromium 159 on Linux with default font hinting     | agree 29 of 30. cv-17 disagrees inside the band (server 974 px, limit 978, this run 994). 5 of 30 heights differ, by up to 26 px | same                                               | `out/engines/chromium-default-hinting-linux-proxy.json`     |

**The server must launch Chromium with `--font-render-hinting=none`.** Without it, Chromium in the Linux Docker image hints glyph advances and breaks lines differently from Firefox and WebKit on 5 of 30 CVs (cv-02, cv-06, cv-17, cv-22, cv-27), by 20 to 26 px, more than one line. With the flag, Chromium, Firefox and WebKit give identical heights on all 30, and the verdicts equal the ones committed at `e8540220`. `--disable-font-subpixel-positioning` gave the same heights. `--enable-features=FontSubpixelPositioning` did not help. The server runs Linux on Railway, so OC-12's PDF worker needs the flag, and `src/server/paper/pdf.test.ts` should pin it.

The sheet measures screen layout in an iframe, 794 px wide, with the same print HTML, template CSS and WOFF2 files the server uses. It shows each verdict next to the server's and a pass line, and Copy results gives JSON that `scripts/compare.mjs` reads from `out/devices/`.

## G1d

Predicate: "Pass when `pdftotext`, `pdf.js` and one ATS-style parser read every word of the corpus in reading order as NFC with bullets and links, fonts are embedded, and the DOCX opens in Word, Google Docs and LibreOffice with headings, bullets and right-aligned dates."

The expected text is every word of the document in order, with section titles uppercased as the template shows them and a `•` token before each bullet (`expectedWords` in `src/print-html.js`). A reader passes a CV when its whitespace-split NFC tokens equal that list exactly. One allowance: an entry's date may come after the first line of a wrapped title, because that is where it sits on the page. `pdftotext` used it 3 times. The ATS-style parser is pdfminer.six with default layout analysis (`pdf2txt.py`), the extractor that open-source resume parsers such as pyresparser use. Commercial ATS parsers are closed and were not measured.

| Clause                                                                   | Result                                                                                                                                                                                                                         | Evidence                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| `pdftotext` reads every word in reading order                            | **fail, 19 of 30**                                                                                                                                                                                                             | `out/export-check.json` `results[].pdftotext` |
| `pdf.js` reads every word in reading order                               | **fail, 22 of 30.** Every character is there in order, 30 of 30                                                                                                                                                                | `results[].pdfjs`                             |
| ATS-style parser (pdfminer.six) reads every word in reading order        | **fail, 19 of 30**                                                                                                                                                                                                             | `results[].pdfminer`                          |
| NFC                                                                      | **pass, 30 of 30** in all three readers                                                                                                                                                                                        | `nfc` fields                                  |
| Bullets                                                                  | present as `•` in all three readers. The token check covers them, so they pass wherever order passes                                                                                                                           | `results[]`                                   |
| Links                                                                    | **pass, 30 of 30.** `pdf.js` link annotations equal the document's URLs                                                                                                                                                        | `results[].links`                             |
| Fonts embedded                                                           | **pass, 30 of 30.** `pdffonts`: every font embedded, subset, with a ToUnicode map                                                                                                                                              | `results[].fonts`                             |
| DOCX opens in LibreOffice with headings, bullets and right-aligned dates | **pass, 30 of 30.** Outline levels 1, 2 and 3 match the name, sections and entries. List items equal the bullets. Links equal the URLs. All 136 dates end within 0.06 pt of the right margin. Every word is in the text export | `results[].docx.libreoffice`, `out/docx-lo/`  |
| DOCX opens in Word                                                       | **operator**                                                                                                                                                                                                                   | `out/docx/`, the device sheet                 |
| DOCX opens in Google Docs                                                | **operator**                                                                                                                                                                                                                   | same                                          |

All commands: `node scripts/run-all.mjs` (steps `build-docx`, `render-variants` and `export-check`).

### Why reading order fails

1. **Line breaks at a hyphen.** The portfolio URL in the contact line and words such as "two-week" wrap after their hyphen. `pdftotext` then dehyphenates and drops the hyphen: `portfolio.example.com/tran-minh-anh` comes out as `tran-minhanh`, and "two-week" as "twoweek". That is lost text, and a wrong URL for anyone who copies it. `pdf.js` and pdfminer keep every character but split the word in two. 8 CVs.
2. **The right-aligned date column.** pdfminer's layout analysis groups each date into its own text box and prints it after one or more bullets (for example cv-03: "08/2023 – 04/2024" lands between the two lines of a bullet). `pdftotext` prints the education date after the paragraph below it in 6 CVs (cv-05, cv-19, cv-23, cv-25, cv-28, cv-29).

### Template variants

`scripts/render-variants.mjs` prints the corpus with three changes, measures their fit and runs the same readers. `out/variants/`, `out/variants/fit-effect.json`.

| Variant                                                                              | `pdftotext` | `pdf.js`  | pdfminer  | Fit effect                                 |
| ------------------------------------------------------------------------------------ | ----------- | --------- | --------- | ------------------------------------------ |
| Current template                                                                     | 19/30       | 22/30     | 19/30     | n/a                                        |
| `nobreak`: links and hyphenated words get `white-space: nowrap`                      | 24/30       | 30/30     | 23/30     | no height changed                          |
| `nobreak` plus a filler: the gap before a right-aligned date holds no-break spaces   | 24/30       | 30/30     | 30/30     | no height changed                          |
| `nobreak` plus an inline date: the date follows the title on its line, 8 px after it | **30/30**   | **30/30** | **30/30** | cv-28 is 29 px shorter, no verdict changed |

NFC, links and fonts stay 30 of 30 in every variant. Only the inline date passes all three readers. It contradicts `research/design-spec.md`, which draws the entry with "bold title left, date range right-aligned". The filler keeps that look and fixes pdfminer, but `pdftotext` still moves 6 education dates.

### DOCX

`src/docx.js` builds the Word file from the document JSON with `docx` 9.16.2: A4 with the template's margins, the name as Heading 1, sections as Heading 2, entry titles as Heading 3 with a right tab stop at the content width for the date, real list bullets from a numbering definition, and `ExternalHyperlink` links. The first build named the heading styles "Heading 1" to "Heading 3", and LibreOffice read none of them as headings (0 of 30). Word's built-in names are lowercase "heading 1" to "heading 3". With those names and an explicit outline level, LibreOffice reads 30 of 30. The DOCX names Inter or Be Vietnam Pro but does not embed them. LibreOffice in the container substituted them, and 4 CVs that print on 2 pages (cv-04, cv-05, cv-19, cv-20) fit on 1 page in LibreOffice. The plan already labels the Word download as an editable copy whose layout may differ.

## What the root must decide

1. **Date placement.** G1d fails on the current template. Choose one:
   - Adopt `nobreak` and inline dates. G1d's PDF half then passes 30 of 30. The design spec's right-aligned date changes for the PDF and editor.
   - Adopt `nobreak` and the filler, and keep right-aligned dates. pdfminer passes. `pdftotext` still moves the education date after its paragraph in 6 of 30, so the clause stays failed unless the predicate accepts it.
   - Keep the template and record G1d as failed for reading order.
2. **Adopt `--font-render-hinting=none`** as the server's Chromium launch flag for OC-12, whatever is chosen above.
3. **Run the operator checklist** ([g1cd-checklist.md](g1cd-checklist.md)) for the six browsers and the two DOCX apps.

## Files

- `src/print-html.js`, `src/template.css`, `src/fonts.css`, `src/fonts/`: the print HTML and template, shared by the server and the sheet.
- `src/measure.js`, `src/compare.js`: the measurement, verdict and comparison, shared too.
- `src/docx.js`: the Word builder.
- `scripts/`: `gen-corpus`, `build-web`, `measure-server`, `build-docx`, `measure-engines`, `render-variants`, `compare`, `export-check` and `run-all`.
- `web/`: the device sheet. `dist/` is the built sheet that `gh-pages` hosts.
- `out/`: `server-verdicts.json`, `pdf/`, `engines/`, `devices/`, `compare.json`, `docx/`, `docx-lo/`, `variants/`, `export-check.json`, `gate.json`, and the sheet screenshots `page-390-webkit.png` and `page-1440-chromium.png`.

---
