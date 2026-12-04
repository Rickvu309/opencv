# G1f. CV import

Branch `spike/g3`, code in `spikes/g1f/`. Run on 2026-11-30 on the cloud box (Linux arm64, Node 24.21.0) with `unpdf` 2.2.3, `mammoth` 1.13.0, `docx` 9.16.2 and `@anthropic-ai/sdk` 1.14.0. `01-tech-stack.md` says "exact pins" for `unpdf` and `mammoth` without naming versions, so this run pins the current npm versions.

## Verdict

**Pass on this corpus, for both Claude Haiku 5.5 and Claude Sonnet 5.5.** All 1,207 extracted lines across 40 files were placed. No content was invented. Field accuracy is written down below. Sonnet's fields are close to exact, and Haiku's are slightly weaker on entry titles and on bullets in Word files.

**Limit.** The corpus is clean. It is 30 synthetic CVs rendered by opencv's own Chromium template, plus 10 Word files made from the same data. Nothing tests two-column layouts, headers and footers, page numbers, tables or scans. The review screen's unplaced list was never exercised: no line was unplaced. A real-world import set is still owed.

## Pass predicate, from `03-build-plan.md`

> G1f. Import. Run text extraction plus Claude structured output on 30 labelled CVs. Pass when every source line is placed or listed as unplaced, field accuracy is written down, and no content is invented.

| Clause                                                           | Haiku 5.5                                                                             | Sonnet 5.5       | Evidence                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------- |
| Text extraction plus Claude structured output on 30 labelled CVs | done. 30 PDFs and 10 DOCX, 40 imports                                                 | done. 40 imports | `out/extracted/`, `out/import/{haiku,sonnet}/`      |
| Labels written from the source data before any model call        | done. Commit `d47ab27c4` comes before the first import call                           | same             | `labels/`, `labels/WRITTEN_AT.txt`                  |
| Every source line placed or listed as unplaced                   | **pass.** 40 of 40 files, 0 of 1,207 lines missing, 0 bad line references, 0 unplaced | **pass.** Same   | `out/scores-*.json` (`missingLines`, `invalidRefs`) |
| Field accuracy written down                                      | done. Table below                                                                     | done             | `out/scores-*.json`                                 |
| No content invented                                              | **pass.** 0 output tokens absent from the source text                                 | **pass.** 0      | `out/scores-*.json` (`inventedTokens`)              |

## Method

1. **Corpus.** The 30 synthetic CVs come from `origin/spike/g1cd` (`corpus/corpus.json`, 15 vi and 15 en, 10 of them two pages). The PDFs are the Chromium `page.pdf()` files G1c and G1d rendered from the template, so the text layer is real. `render.mjs` builds 10 DOCX files (5 vi, 5 en) from the same data with `docx`: headings, a tab before each date, and real Word bullets.
2. **Labels.** `labels.mjs` writes the expected fields from the source JSON, before any model call: name, contact items, section kinds and titles, entry titles and dates, and every paragraph and bullet.
3. **Extraction.** `unpdf` `extractText` per page, or `mammoth.extractRawText`. Lines are numbered L1 to Ln, with empty lines dropped.
4. **Import.** One call per file, effort `low`, through `output_config.format` with a strict JSON schema that has no recursion (`import.mjs`, `IMPORT_SCHEMA`). Every text field carries the line numbers it came from, and `unplaced` lists each line it could not place, with a reason.
5. **Scoring** (`score.mjs`):
   - Coverage: the cited lines plus the unplaced lines must equal every line.
   - Invention: every word of every output field, including unplaced text, must appear in the extracted text (NFC, lower case).
   - Accuracy: fields are compared with the labels after NFC and whitespace normalisation. Section titles are compared ignoring case, because the template sets them in capitals with CSS and the text layer holds the capitals.

## Field accuracy

| Field                               | Haiku, all 40 | Haiku, PDF | Haiku, DOCX | Sonnet, all 40 | Sonnet, PDF | Sonnet, DOCX |
| ----------------------------------- | ------------- | ---------- | ----------- | -------------- | ----------- | ------------ |
| Name                                | 1.000         | 1.000      | 1.000       | 1.000          | 1.000       | 1.000        |
| Contact items (recall)              | 0.994         | 0.992      | 1.000       | 1.000          | 1.000       | 1.000        |
| Section title (recall)              | 1.000         | 1.000      | 1.000       | 1.000          | 1.000       | 1.000        |
| Section kind                        | 1.000         | 1.000      | 1.000       | 1.000          | 1.000       | 1.000        |
| Entry title (recall)                | 0.962         | 0.949      | 1.000       | 1.000          | 1.000       | 1.000        |
| Entry date (matched entries)        | 1.000         | 1.000      | 1.000       | 1.000          | 1.000       | 1.000        |
| Paragraph and bullet text (recall)  | 1.000         | 1.000      | 1.000       | 1.000          | 1.000       | 1.000        |
| Bullet or paragraph type            | 0.962         | 0.997      | 0.865       | 0.998          | 1.000       | 0.992        |
| Block placed in the right entry     | 0.970         | 0.959      | 1.000       | 1.000          | 1.000       | 1.000        |
| Text copied verbatim from its lines | 0.994         | 0.992      | 1.000       | 0.993          | 0.991       | 1.000        |
| Cost, 40 files                      | $0.064        |            |             | $0.829         |             |              |
| Mean time per file                  | 8.5 s         |            |             | 7.6 s          |             |              |

What the misses were:

- **Haiku entry titles.** In 7 project entries that carry only a year, Haiku left the year in the title ("... thành phố 2024") and set no date. The text is not lost, but the date field is empty.
- **Haiku bullet type on DOCX.** mammoth's raw text drops Word's bullet glyphs. In one file (cv-15) Haiku called 13 bullets paragraphs. OC-14 should send mammoth's HTML, or mark list paragraphs, instead of raw text.
- **Haiku contact.** In one PDF (cv-05) a link wrapped mid-word, and Haiku kept a space inside it.
- **Verbatim below 1.0 on both models.** These are links that wrap across two lines. The model joined them correctly with no space, but the check joins lines with a space. They are not errors.

## Cost and model choice

- Import costs $0.0016 a file on Haiku and $0.021 on Sonnet, at effort `low`.
- Either model passes the predicate. Sonnet is the one that keeps entry dates and bullet types right on Word files.
- If Free runs on Haiku, imports can stay on Sonnet at about 2 cents each, recorded with `purpose: "import"`.
- Total G1f spend was $0.893.

## Rerun

```sh
cd spikes/g1f && npm ci
export ANTHROPIC_API_KEY=...   # from a file, never on the command line
npm run all                    # labels, render and extract, import on haiku and sonnet, score both
```
