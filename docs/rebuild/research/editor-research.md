# Paper editor research: how to build it so it is built once

Goal (the user's): rebuild opencv from a blank repo and turn the Brilliant designs into a real product. The hardest part is Paper, the CV and letter editor. It looks like Google Docs: a menubar, a toolbar and an A4 page. A Coach panel edits the document and shows "three" struck in red next to an inserted green "3", with Undo. This file says how to build that editor so it does not get rewritten a sixth time.

Evidence labels: **measured** (I ran it this session), **read** (a page, file or commit I opened this session), **inferred** (my reasoning), **guess**. Every URL below was fetched this session by me or by a research subagent whose report I relay. Where the subagent and I disagree, I say so.

Companion files in this scratchpad: `legacy-report.md` (old app), `design-spec.md` (screens), `stack-research.md` (general stack). This file does not repeat them. Where `stack-research.md` already decided something (Tiptap 3 MIT core, server Chromium for PDF), this file tests the decision and adds what it lacks.

---

## 0. Answer first

**Recommendation.** One native contenteditable ProseMirror editor (through Tiptap 3's MIT core) over a **typed CV schema**, laid out by the browser with the same HTML and CSS that headless Chromium prints. Sections, entries and bullets are typed blocks with stable ids. Inside each block, text is free rich text. This is the "hybrid" model: structured blocks edited inline on the rendered page.

- **Pages.** One A4 sheet (794 x 1123 CSS px). CVs and letters are meant to fit one page, so v1 ships no live multi-page pagination. Overflow shows as a red margin line and "3 lines over". A second page, if the product ever wants it, is block-level spacer decorations on the same single contenteditable.
- **Fits one page.** The browser measures the sheet as a fast hint. Server Chromium prints the exact same HTML and is the verdict. Integer-pixel line metrics make Chromium and WebKit agree to the pixel (measured below).
- **Coach edits.** The Coach calls small typed tools (`replace_text(blockId, expect, replace)`, `insert_block`, `delete_block`, `set_field`). The server turns each call into ProseMirror steps that write **suggestion marks** into the document, tagged with a change id and a run id. Undo of a Coach change is "reject the marks with this id". Because the marks live in the document, later typing moves them for free. That deletes the old app's whole receipt-mapping and refusal machinery.
- **Sync.** The server is the one ordered authority for each Paper (the `prosemirror-collab` protocol: one integer version, steps in, steps out). Person and Coach are the only two writers. No CRDT.
- **Export.** PDF is Playwright Chromium printing a read-only print route of the SPA that renders the same components and CSS. DOCX is the `docx` package mapped from the document JSON. Import is text extraction plus Claude structured output into the schema.

**Runner-up.** The Reactive Resume v6 model: structured fields edited in plain native inputs, and the page the person sees is the export renderer's real output. Fit is exact by construction and Vietnamese input is as safe as any form. It loses "type on the page like Google Docs" and free formatting. Switch to it if the IME spike (S1) fails on a primary platform, or if fit verdicts disagree beyond tolerance (S3). Section 9 has the triggers.

**Against `stack-research.md`.** Same engine pick (Tiptap 3 MIT core, CV schema, single A4 sheet, suggestion marks) and same export pick (server Chromium, `docx`). This file adds: the causal chain that justifies it; a measured cross-engine height test that answers its risk #2 (whole-pixel metrics remove the Chromium-WebKit gap); the server as `prosemirror-collab` authority so Coach can edit with the tab closed; holding Coach steps during composition (two open Tiptap issues show why); and a real-device IME matrix that separates composition IMEs from backspace-replace IMEs. Reactive Resume v6 (MIT) already ships "Fit to one page" and AI proposals with struck and highlighted words; read its code before building those two features.

**What the old app got wrong, in one sentence.** It tried to build a general word processor (columns, tables, photos wrapping, headers, Word fidelity, same page on every screen, live sync) for a product whose page is one CV, and every rewrite kept that scope and changed only the engine.

---

## 1. Why the old Paper was rebuilt five times (the causal chain)

Sources: `git -C /Users/quanvu/OpenCV log archive/v1`, ADRs 0004, 0005, 0008, 0009 at `archive/v1`, and GitHub issues in `Rickvu309/opencv` read with `gh` (#857, #858, #1188, #1195, #1562, #1631, #1651, #2153, #2156, #2163, #2265). All **read**.

| Gen | Dates | What it was | Why it was replaced |
|---|---|---|---|
| a | Aug 25 to Nov 2 | Structured CV field editor. jsonb content with v1/v2 codecs, fields focused on a canvas (`QVE-121`, `QVE-205..211`). | #858 (Nov 2): "Today a CV stores plain words only." Epic #857 then asked for a complete word processor: fonts, colours, named styles, tables with cell sizing, one or two columns, photo crop/rotate/wrap, page setup, version history, DOCX/PDF/print fidelity, "with the polish of a modern editor such as Linear". The field editor could not carry rich text, so it was dropped instead of extended. |
| b | Nov 2 to 4 | BlockNote block editor with a Yjs update log (`a1831b78`, `fa76540b`). | A block editor has no page model and stores its own nested block tree. Within days the product wanted the imported Word file kept untouched. |
| c | Nov 8 to 12 | "Word pages": the imported .docx stays the source of truth, edits are patched into its XML (#1188 "Word files keep their untouched content", #1195 "original bytes"). | ADR 0008: four document kinds, three editors and 33 operations, "several as the same verb once per kind". Then "the product moved to a free writing page" and the Word page became a second editor forever. |
| d | Nov 15 to 27 | Tiptap + Yjs (`packages/paper-crdt`, still carrying BlockNote's `.bn-block` CSS). Pages first came from the experimental CSS `column-height` + `column-wrap: wrap`, behind a `CSS.supports` check (`native-layout-flow-view.ts` before `0d5c00e0`), so real pages showed only in browsers with that feature and never with a photo (#1651). Then measured decorations re-split pages per keystroke (`native-layout-measured-pagination.ts`). | ADR 0004: semantic rebase was disabled because a second text representation flattened structure, so Yjs merge carried rich state the editor did not own. ADR 0009's person audit: Ctrl+A, End, a key wiped the Paper; Enter left a list; rich paste dropped; hidden header fields caught the caret; **200 ms per keystroke on a three-page CV**; bold over several paragraphs bolded one; no PDF; Word lost headings and links. #2153: "Every redesign so far changed the look, not the engine underneath." |
| e | Nov 27 to 28 | Headless ProseMirror (model, state, transform, history, collab) with **no** `prosemirror-view`. A hidden textarea takes keys and composition. Own line breaking in integer millipoints from generated font metrics. Server PDFKit. Server change log. | Never shipped long enough to fail. ADR 0009 lists what it now owns: "caret, selection, composition, phone selection, accessibility and spelling". The Vietnamese prototype (#2156) asked for macOS Telex, Unikey, EVKey, iOS and Android, but the issue closes as "Filed by mistake", and ADR 0009 says those were "not testable on Linux" and left for real devices. Its named way out is exactly the recommendation in this file: "`prosemirror-view` on one long editable page with our page boundaries as decorations". |

**The shared premise** (per Attack the Premise). Every generation assumed the same sentence: *Paper must be a general word processor whose page is pixel-identical everywhere.* Gen a died because it was not a word processor. Gen b and d died on word-processor features (pages, columns, Word fidelity, paste) plus a second state model (Yjs) that fought the editor. Gen c died because Word fidelity became a second document kind. Gen e paid for pixel identity with its own text input layer, the one part browsers do better than any app for Vietnamese.

**Test the premise against the designs.** The Brilliant screens (W4.1 to W4.17, exported this session) show one A4 page with a CV skeleton: name, contact line, uppercase section headings with a rule, entries with a right-aligned date, bullets, grey placeholders. File > Template offers Classic, Modern, Compact. The Coach checks "fits one page" (`design-spec.md` section 2). No screen shows columns, tables, page two, headers, footers or wrap-around photos. The premise is false for this product. A CV editor with a Google Docs skin is enough. **Inferred, but from the design file and the epic text, both read.**

**Five concrete mistakes to not repeat.**
1. Scope came from a feature checklist (#857 lists about 60 capabilities), not from the design. Each capability forced engine work.
2. Two state models for one document (BlockNote or Tiptap state plus Yjs). ADR 0004 shows the cost: rebase disabled, foreign changes refused while local edits were pending.
3. Pagination inside the editing surface, recomputed per keystroke. That is where the 200 ms keystroke came from (**inferred** from the measured-pagination code living in the keystroke path, `native-layout-measured-pagination.ts`).
4. Replacing the browser's text input to win pixel identity across engines. Pixel identity is only needed between the page the person checks and the PDF they send. Both can be Chromium.
5. Real-device Vietnamese input was never tested in any generation. For a product whose users type Vietnamese, this is the first test, not the last.

What the old app got right and the rebuild should keep: ProseMirror's model, steps and collab protocol; one command path for person, Coach and agents; `expect` text on every Coach edit; Vietnamese-complete fonts chosen on purpose (Caladea dropped for 37 missing code points); PDF verified with text extractors; a CV corpus for tests (`packages/paper-corpus`).

---

## 2. How real products build this

(From the products subagent unless marked. It fetched first-party pages where it could. Rows marked search-only are weak and need a hands-on check before anyone quotes them.)

| Product | Model | Engine | Pages | Fit to page | How AI edits apply |
|---|---|---|---|---|---|
| Google Docs | (a) free-form | Canvas since 2021, plus an off-screen contenteditable for IME | Yes | n/a | Gemini edits arrive as document suggestions; accept one, Accept all, Reject all ([support](https://support.google.com/docs/answer/13447609)) |
| Word for the web | (a) | Own (inferred) | Editing view shows no page breaks; reading and print match print layout ([support](https://support.microsoft.com/en-us/word/differences-between-using-a-document-in-the-browser-and-in-word)) | n/a | Copilot page lists Replace, Insert below, Regenerate ([support](https://support.microsoft.com/en-us/word/edit-with-copilot-in-word)) |
| Notion | blocks | Block tree (UUID, type, properties, content), React ([blog](https://www.notion.com/blog/data-model-behind-notion)) | No | No | not verified |
| Craft, Dropbox Paper, Coda | blocks | not verified | No (inferred) | No | not verified |
| **Reactive Resume v6** (MIT) | (b) to (c) | Zod schema, Tiptap for rich text fields, "Forme" renders the PDF in a worker in browser and server, PDF.js shows it; "No Browserless, Chromium, or external print service is needed" ([README](https://raw.githubusercontent.com/AmruthPillai/Reactive-Resume/main/README.md), read by me) | Planned page count, "Add page 2" | **Yes.** "Fit to one page" steps density (Roomy, Normal, Compact), then margins (Wide, Normal, Narrow), then text size 0.5 pt at a time, floor 9 pt; restores the design if it still fails; one Undo reverses the whole fit ([guide](https://docs.rxresu.me/guides/fitting-content-on-a-page), read by me) | Proposals, never direct writes. "A small wording change marks only the words it changes: removed words struck through, added words highlighted." Text edits accept one by one; structural changes accept as a set; stale ones show "Out of date"; "Page fit compares the printed page count before and after the edits" using "private copies with the current design" ([guide](https://docs.rxresu.me/guides/using-ai-in-the-builder), read by me) |
| OpenResume (AGPL-3.0) | (b) | Next.js, Redux, react-pdf out, pdf.js parser in ([repo](https://github.com/xitanggg/open-resume)) | single PDF | No | none |
| Rezi | (b) | not verified | | line-height and section-spacing controls ([help](https://intercom.help/rezihelp/en/articles/12128966-reduce-line-height-section-spacing)) | highlight, "Rewrite Bullet", several options ([docs](https://www.rezi.ai/rezi-docs/ai-bullet-point-rewriter-explained)) |
| Enhancv | unclear | | single or multi-page templates | manual margin, spacing, font, line-height; AI "can reword to fit" ([page](https://enhancv.com/ai-resume-builder/)) | inline assistant |
| Teal, Kickresume, Resume.io, FlowCV, Novorésumé | (b) | search-only | | | per-bullet or per-section "rewrite with AI", accept or regenerate (search-only) |

**Google Docs canvas, why and at what cost.** Google said the move is "to improve performance and improve consistency in how content appears across different platforms" ([Workspace Updates, 2021-05](https://workspaceupdates.googleblog.com/2021/05/Google-Docs-Canvas-Based-Rendering-Update.html)). Input still goes through an off-screen contenteditable, which misses some text-input UI so the emoji picker lands in the wrong place, and Word Online can cancel a composition when the view updates mid-composition ([EditContext explainer](https://github.com/hpsin/MSEdgeExplainers/blob/main/EditContext/explainer.md)). Canvas editors must build caret, selection and navigation themselves, and browser spell check does not work on them ([Chrome EditContext post](https://developer.chrome.com/blog/introducing-editcontext-api)). WebAIM found only "rudimentary assistive technology support" in the sample ([WebAIM](https://webaim.org/blog/seismic-change-to-docs/)). The "annotated canvas" mode has no public spec; Chromium's reading-mode helper flips a private flag ([gdocs_script.js](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/resources/reading_mode_gdocs_helper/gdocs_script.js)) and extension developers report no documentation ([chromium-extensions thread](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/dLnxATEOcqg)). Gen e of the old app was a small Google Docs canvas architecture without Google's input and accessibility team. **Inferred.**

**Which model makes the four hard requirements easiest.**

| Requirement | (a) free-form pages | (b) form + rendered template | (c) typed blocks edited on the page |
|---|---|---|---|
| Fits one page | Hard: no knobs, the user's text is the layout | Easy: template density knobs, exact preview if the preview is the renderer | Easy: same knobs (density, margins, size) on typed data, re-measured |
| AI edits | Brittle anchors in free text | Easy: `{section, item, field}` | Easy: block id plus `expect` text, shown in place |
| ATS-safe PDF | Needs layout-to-meaning mapping | Easy | Easy: single-column template, real text |
| Vietnamese IME | Good only with native contenteditable | Best: native inputs | Good with one native contenteditable; never rewrite a block while it composes |
| Matches the designs (type on a Docs-like page) | Yes | No | Yes |

(c) is the only column that wins all five. Reactive Resume, the most advanced open CV builder, is moving from (b) toward (c) on its own. **Inferred from the read pages.**

---

## 3. Editor engines in late 2026

(From the engines subagent: versions from `registry.npmjs.org`, sizes from the bundlephobia API (gzip including dependencies, so upper bounds), pricing from each vendor's pricing page, all fetched 2026-11-29.)

| Engine | Latest | Pagination | Schema | Suggestions | gzip | License | Verdict for opencv |
|---|---|---|---|---|---|---|---|
| prosemirror-view (+model, state, transform) | 1.44.0, 2026-11-24 | none | strict | DIY marks (or the Handle plugin) | 55.8 + 14.5 + 19.0 + 22.3 KB | MIT | **Core.** Strict schema, steps, collab, the most composition fixes of any engine |
| Tiptap 3 | 3.35.1, 2026-11-27 | Pages: Team plan $179/mo ($149 annual), Pro package, beta, "pin exact versions" ([pricing](https://tiptap.dev/pricing), [Pages](https://tiptap.dev/docs/pages/getting-started/overview)) | via PM | Tracked Changes paid add-on "not included in any plan", custom price ([docs](https://tiptap.dev/docs/editor/extensions/functionality/tracked-changes)) | core 37.3, starter-kit 108.8 KB | MIT core | **Use the MIT core only**, as the React layer and toolbar extensions |
| Lexical | 0.53.0, 2026-10-28 | none | node classes, no schema validation | none | 69.4 KB | MIT | Rejected: build both pagination and suggestions; composition work is mostly Korean and Android ([CHANGELOG](https://raw.githubusercontent.com/facebook/lexical/main/CHANGELOG.md)) |
| Slate / Plate | 0.147.4 / 53.5.2 | none | optional | Plate has none found | 57.9 / 104 KB | MIT | Rejected: Vietnamese loss reports ([slate#5918](https://github.com/ianstormtaylor/slate/issues/5918), [plate#3869](https://github.com/udecode/plate/issues/3869), [plate#3937](https://github.com/udecode/plate/issues/3937)); React re-render during composition (inferred) |
| BlockNote | 0.57.0 | none | block schema | none | 189.9 + 260.4 KB | MPL-2.0 core, `xl-*` (AI, DOCX, multi-column) GPL-3.0 or proprietary | Rejected: old gen b; no page model; license on the parts you need |
| Remirror | 3.0.3, 2025-08-02 | none | PM | none | 48.2 KB | MIT | Rejected: stagnant |
| Milkdown | 7.23.1 | none | PM, markdown-centric | none | 98.1 KB | MIT | Rejected: markdown model |
| Quill 2 | 2.0.3, 2024-11-30 | none | Delta | none | 57.5 KB | BSD-3 | Rejected: stagnant, open iOS Vietnamese bug ([quill#3036](https://github.com/slab/quill/issues/3036)) |
| CKEditor 5 | 49.1.0 | Pagination on the Custom plan only, predicts breaks for export, decoupled editor only, off outside Chromium ([docs](https://ckeditor.com/docs/ckeditor5/latest/features/pagination/pagination.html)) | own model | Track Changes $299/mo add-on ([pricing](https://ckeditor.com/pricing/)) | 519.3 KB | GPL-2+ or commercial | Strongest commercial alternative; cost and GPL rule it out for v1 |
| TinyMCE | 8.11.0 | page break only | HTML | paid Suggested Edits ([pricing](https://www.tiny.cloud/pricing/)) | 175.2 KB | GPL-2+ or commercial | Rejected |
| Syncfusion, OnlyOffice, Collabora | | own layout | OOXML/ODF | yes | n/a | commercial / AGPL / unverified | Rejected: word processors, the scope this product does not need |
| canvas-editor (`@hufe921/canvas-editor`) | 1.3.0 | native pages | element list | none in README | 231.5 KB | MIT | Rejected: hidden textarea plus own layout, the old gen e architecture ([README](https://raw.githubusercontent.com/Hufe921/canvas-editor/main/README.md)) |

**ProseMirror's composition record** (from the prosemirror-view 1.44.0 CHANGELOG on [unpkg](https://unpkg.com/prosemirror-view@1.44.0/CHANGELOG.md)): 1.43.0 (2026-11-19) no longer gets stuck when a browser skips `compositionend`; 1.42.9 stops dispatching Enter or Backspace during composition; 1.41.9 adapts to Chrome no longer firing key events for Backspace during composition; 1.41.5 Safari empty-cell composition; 1.41.4 Chrome Windows composition before an absolutely positioned widget; 1.41.0 Safari composition after changing active marks. Transactions that come from DOM composition carry a `"composition"` meta. No entry names Vietnamese. ProseMirror's repos moved to code.haverbeke.berlin and its tracker could not be searched (bot wall), so "no Vietnamese issues in ProseMirror" means "none findable".

**Two open Tiptap issues sit exactly on opencv's path.**
- [tiptap#8817](https://github.com/ueberdosis/tiptap/issues/8817): a remote (Yjs) change in the same text run aborts an active composition (reproduced with Korean). [PR #8822](https://github.com/ueberdosis/tiptap/pull/8822) proposes holding remote changes during composition. A Coach step landing in the paragraph you are typing in is the same event. The design in section 8.5 holds Coach steps until `compositionend`.
- [tiptap#8626](https://github.com/ueberdosis/tiptap/issues/8626): Backspace cancels composition after a prosemirror-view 1.42.7 change. Pin prosemirror-view at or above 1.43.0 and run S1 against the exact pinned versions.

**Judgement.** Among contenteditable engines, ProseMirror has the strictest schema (which the CV structure needs), real steps and a collab protocol (which Coach edits need), and the longest list of fixed composition bugs. If ProseMirror fails real-device Vietnamese input, no other contenteditable engine on this list is likely to pass, so the fallback is a different editing model (section 11), not a different engine. **Inferred.**

---

## 4. Pagination and "fits one page"

**Approaches, and which keep native contenteditable.**

| Approach | Example | Native IME | Cost and limits |
|---|---|---|---|
| CSS paged media or multicol inside the editor | Old gen d: `column-height` + `column-wrap: wrap` | Yes | Experimental, browser-gated, failed with photos (#1651). Avoid. |
| Pages as document nodes, content moved between them | `tiptap-extension-pagination` exports `PageNode`, `BodyNode` ([README](https://cdn.jsdelivr.net/npm/tiptap-extension-pagination@2.1.4/README.md)) | At risk: text moves between nodes, worst during composition (inferred) | Schema pollution; every command must know about pages. Avoid. |
| Spacer decorations in one contenteditable | `tiptap-pagination-plus` 3.1.0 MIT ([npm](https://registry.npmjs.org/tiptap-pagination-plus)), Tiptap Pages (paid, beta) | Yes, if decorations do not change during composition | Measuring on every keystroke is how gen d reached 200 ms. Tiptap Pages: "a block taller than a page causes an infinite layout loop", no browser print, pin exact versions ([docs](https://tiptap.dev/docs/pages/getting-started/overview)) |
| Two layers: editable flow plus rendered page preview | Reactive Resume v6 (Forme + PDF.js), Paged.js ([repo](https://github.com/pagedjs/pagedjs)) | Yes (inputs are plain) | Two layouts must agree, or the preview must be the export. Editing is not on the page. |
| Own layout, hidden input | Google Docs, old gen e | Only as good as your own input layer | Multi-year build. Avoid. |
| **One A4 sheet, overflow indicator, no live pagination** | Recommended for v1 | Yes | Ships the design as drawn. Page 2 later via block-level spacers. |

**Measured: does the same HTML lay out the same in three engines and in Chromium's PDF?** I copied the other agent's probe (`scratchpad/proto-fit`) into `scratchpad/editor-proto` and ran it with Playwright 1.65 on this Mac: a one-page Vietnamese CV ("Nguyễn Thị Thuỳ Linh", 21 text runs), fonts Inter and Be Vietnam Pro via `@fontsource`, each confirmed loaded with `document.fonts` and confirmed to change glyph widths (first bullet 620.5 px vs 586.8 px on line one).

| Run | Chromium | WebKit | Firefox | Chromium PDF |
|---|---|---|---|---|
| Original CSS (`10.5pt`, `line-height:1.4`, pt margins) | 838.50 px | 822.02 px | 842.23 px | 838.50 px, 1 page |
| Integer px metrics (`14px/20px`, px margins), `cv-int.html` | 846.06 px | **846.06 px** | 849.57 px | n/a |
| Lines per text run, all runs | identical in all engines, both fonts | | | identical |

What the numbers say:
- Line breaks matched in every engine for both fonts. Page height did not: 20 px spread (2.4% of A4) with fractional line heights. **Measured.**
- The spread comes from fractional line boxes: 10.5 pt is 14 px, times 1.4 is 19.6 px, and engines round line boxes differently. With whole-pixel line heights and px spacing, Chromium and WebKit agree to the hundredth of a pixel, and Firefox is 3.5 px (0.4%) taller. **Measured** for the totals; the rounding cause is **inferred**.
- Chromium's PDF of the page has the same height and line count as Chromium on screen. `pdftotext` returns the Vietnamese text in reading order, NFC-normalized, and `pdffonts` shows the fonts embedded as subset CID TrueType with ToUnicode maps. CSS list markers did not come out as text, so bullets should be real "•" characters if ATS parsers should see them. **Measured.**
- Limits: one document, one machine, headless engines. Safari on real macOS and iOS, and real Windows font rendering, are not covered. Near-boundary cases need a corpus (spike S3).

**How to compute "fits one page" so it matches the PDF.**
1. One template CSS file per template, used by the editor and by the print route. All type and spacing tokens in whole CSS pixels (the design already uses 794 x 1123 and padding 72/88). Fonts self-hosted as the same WOFF2 files everywhere.
2. Client hint: measure the sheet's content height after each transaction, throttled to an animation frame, skipped while `view.composing`. Show "Fits", "Almost full" (within one line), or "N lines over".
3. Server verdict: on save (debounced) and before export, Playwright loads the print route, waits for `document.fonts.ready`, reads the same measurement and returns `{fits, overflowPx, pages}`. That is the number Coach and the File > Download dialog trust.
4. Fit assist, borrowed from Reactive Resume: a "Fit to one page" action that steps density, then margins, then size, with one Undo. The Coach's "Shorten to one page" chat (W4.13) is the content-side counterpart.

Typst as the shared typesetter would make preview and PDF agree by construction ([typst.ts](https://github.com/Myriad-Dreamin/typst.ts) renders in the browser via WASM), but the page the person types on would then be a canvas or SVG, which brings back the gen e input problem. Typst fits only the runner-up (form editing). Its PDF output is tagged by default ([docs](https://typst.app/docs/reference/pdf/)).

---

## 5. AI edits on the document

**How products do it.** Google Docs Gemini writes suggestions you accept or reject. Reactive Resume writes proposals with words struck and highlighted, accepted per text edit or per structural set, marked "Out of date" when the passage changed. Tiptap's paid Tracked Changes has eight change types with author, time and id ([docs](https://tiptap.dev/docs/editor/extensions/functionality/tracked-changes)); its AI Toolkit can show edits as suggestions but is a paid add-on on a private registry ([docs](https://tiptap.dev/docs/content-ai/capabilities/ai-toolkit/overview)). CKEditor 5 Track Changes is premium ([docs](https://ckeditor.com/docs/ckeditor5/latest/features/collaboration/track-changes/track-changes.html)). Cursor streams the agent's diff live ([docs](https://cursor.com/docs/agent/review)). Copilot in Word and Grammarly could not be verified this session.

**ProseMirror library.** `@handlewithcare/prosemirror-suggest-changes` ([repo](https://github.com/handlewithcarecollective/prosemirror-suggest-changes)) stores suggestions as marks: `insertion`, `deletion` (the text stays in the doc), `modification`, plus `blockBoundarySuggestion` for splits and joins. `withSuggestChanges` rewrites transactions into suggestion transactions. It exports `applySuggestion(s)`, `revertSuggestion(s)` and range variants. Adjacent suggestions join unless you pass `preventJoin`; ids come from `generateId`. Its README is silent on history. It is 0.1.8 with a small user base (`stack-research.md`). `prosemirror-changeset` derives inserted and deleted ranges from step maps and can simplify to whole words ([repo](https://github.com/ProseMirror/prosemirror-changeset), archived, moved).

**Design for opencv.**
- **Granularity.** No source states a recommended granularity. My call: tool calls scoped to a block id, with the exact current text as `expect`. Whole-document rewrite then diff drifts on untouched text and produces noisy marks; JSON patch over ProseMirror JSON lets the model break the schema. Block ids survive concurrent typing; positions do not.
- **Tools.** `read_paper()` returns the document as a compact outline with block ids. `replace_text({blockId, expect, replace})`, `insert_block({afterId, type, content})`, `delete_block({blockId, expect})`, `move_block`, `set_entry_field({entryId, field, expect, value})`. A mismatch returns "out of date" and the model re-reads. The old app proved the `expect` rule.
- **Display.** The server diffs `expect` and `replace` at word level and writes a deletion mark over the removed words and inserted text with an insertion mark. That is exactly W4.1's red "three" and green "3". Each tool call gets a `changeId`; each Coach run gets a `runId`.
- **Undo that survives later edits.** The suggestion lives in the document as marks, so later typing elsewhere maps it for free and typing inside it just edits the suggestion. Coach-row Undo = `revertSuggestions(changeId)`. Run-card "Undo changes" = revert every mark with that `runId`. Keep = apply (drop deletion text, strip insertion marks). This replaces the old receipts, reversal plans, `UndoLater.tla` and the "The Paper changed there since" refusal. Ctrl+Z stays the person's own history; Coach steps arrive with `addToHistory: false`.
- **When to apply.** The designs say both "Changed three to 3" with Undo (applied) and show tracked marks (pending). Treat it as: Coach changes land as visible suggestions immediately, the page and the fit check show the "kept" projection, and the person can Undo each one or the run. Unresolved suggestions are kept when the person closes the panel (W4.3 shows them resolved, so the product owner must pick: auto-keep on close, or keep pending). **Product decision, flagged.**
- **Live writing (W4.11).** While a tool call streams, the client paints a "being written" decoration on the target block. The change lands as one step batch when the call completes. If the person is composing in that block, the client holds the incoming steps until `compositionend`.

---

## 6. Vietnamese specifics

(From the Vietnamese subagent unless marked. It fetched the sources linked.)

**Two input models, and the editor must survive both.**
- **Composition (marked text).** macOS built-in Telex, VNI and Simple Telex; Windows 11 built-in Vietnamese; iOS (Apple's Telex keyboard composes per word, [Apple forum](https://developer.apple.com/forums/thread/811653)); Android keyboards (composition rewrites whole words, Gboard fires extra selection changes, [ProseMirror forum](https://discuss.prosemirror.net/t/contenteditable-on-android-is-the-absolute-worst/3810)).
- **Backspace-replace, no composition at all.** Unikey and EVKey on Windows, OpenKey on macOS send synthetic Backspaces and then the replacement characters. Monkeytype's tracker documents it ([monkeytype#4218](https://github.com/monkeytypegame/monkeytype/issues/4218), open), a Chromium thread says most Vietnamese users prefer it ([chromium-bugs](https://groups.google.com/a/chromium.org/g/chromium-bugs/c/N2UN3EsOKmM)), OpenKey's README names the "Backspace technique" ([OpenKey](https://github.com/tuyenvm/OpenKey)). `isComposing` is never true for these users, so any logic gated on composition does not protect them.

**Where this broke other editors.** VS Code with EditContext broke Unikey and EVKey ([vscode#239559](https://github.com/microsoft/vscode/issues/239559), [vscode#170688](https://github.com/microsoft/vscode/issues/170688), upstream [EVKey#76](https://github.com/lamquangminh/EVKey/issues/76) open, reportedly only with EVKey's "Use clipboard to send key"). CodeJar loses uncommitted ibus-unikey characters when it re-highlights the live contenteditable ([codejar#103](https://github.com/antonmedv/codejar/issues/103), open). Prismic and Obsidian had Unikey and Telex reports ([Prismic](https://community.prismic.io/t/cannot-input-text-with-vietnamese-input-source-unikey/16350), [Obsidian](https://forum.obsidian.md/t/cursor-moved-to-previous-word-line-when-typing-in-vietnamese/81085)). iOS Safari composition freezes if a value is set mid-composition ([WebKit 255857](https://bugs.webkit.org/show_bug.cgi?id=255857)); `compositionend` is lost when content is cleared mid-composition ([WebKit 274702](https://bugs.webkit.org/show_bug.cgi?id=274702)). Firefox macOS once trimmed the space Telex inserted ([Bugzilla 1530649](https://bugzilla.mozilla.org/show_bug.cgi?id=1530649), fixed in 68). Chromium on Android once turned spaces into NBSP in Vietnamese contenteditable ([CL 2497463002](https://codereview.chromium.org/2497463002)). Unikey 4.3 RC3 fixed "dd" becoming "dđ" in inputs with inline autocomplete ([Quản trị mạng](https://quantrimang.com/cong-nghe/da-co-unikey-4-3-kem-chu-ky-so-chung-thuc-moi-tai-ve-va-trai-nghiem-154271)).

**Rules that follow** (inferred from the failures above, all testable in S1):
1. Never write the DOM, the selection or a value inside the block being typed while a composition is live, and never within one frame of a Backspace from a backspace-replace IME. Coach steps, autosave rebuilds, spell marks and placeholders wait.
2. Do not `preventDefault` Backspace or rewrite Backspace handling. Input rules (autoformat "- " to a bullet, smart quotes) run only at word boundaries.
3. Normalize to NFC at boundaries (paste, import, Coach output, save), never inside the live DOM. Fold U+00A0 to a space in storage and search.
4. Disable `autocomplete` on single-line inputs that take names (title field, Apply forms) or test them with the row 6 case.

**Unicode.** NFC and NFD differ under `===`, `length` and `includes` until normalized; MDN recommends NFC for storage ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize)). NFD arrives from macOS file names ([Eclectic Light](https://eclecticlight.co/2021/05/08/explainer-unicode-normalization-and-apfs/)), from Unikey or OpenKey "tổ hợp" output, and from VNI-era documents ([Wikipedia](https://en.wikipedia.org/wiki/Vietnamese_language_and_computers)). Search key: NFD, strip U+0300 to U+036F, map đ to d (đ has no decomposition). Old-style vs new-style tone placement ("hoà" vs "hòa") is not a normalization difference; fold it in search too ([hunspell-vi README](https://raw.githubusercontent.com/1ec5/hunspell-vi/main/README.md)). My measured PDF test above came out NFC.

**Fonts.** All of Inter, Be Vietnam Pro, Noto Sans and Serif, Roboto, Lora, Montserrat, Merriweather, EB Garamond, Source Sans 3, IBM Plex Sans, Lexend and Nunito carry the `vietnamese` subset in Google's metadata ([metadata](https://fonts.google.com/metadata/fonts)). The subagent downloaded the TTFs and measured the line height at which every Vietnamese stacked mark stays inside the line box: Be Vietnam Pro 1.66, Merriweather 1.64, Lora 1.50, Inter 1.48, Roboto 1.38, Noto 1.36, Montserrat 1.22. That only matters under clipping (`overflow: hidden`, line clamps, PDF clip). Never clip a line box. Self-host one WOFF2 per face covering Latin, Latin Extended and the Vietnamese range so the editor, print and DOCX use identical glyphs. W4.7's font list (Comic Sans MS, Calibri, Consolas, Tahoma, Times New Roman, Lobster, Amatic SC) contains system and proprietary faces that the server cannot embed; ship only open faces with Vietnamese coverage and map the rest.

**Line breaking.** Vietnamese is space-separated syllables, Latin letters break at spaces under [UAX #14](https://www.unicode.org/reports/tr14/), and no hyphenation is needed (`hyphens: manual`, `lang="vi"`). Words break between syllables ("sinh | viên"); that is normal.

**Spellcheck.** Chrome ships a `vi-VN` Hunspell dictionary ([spellcheck_common.cc](https://chromium.googlesource.com/chromium/src/+/main/components/spellcheck/common/spellcheck_common.cc), [dictionaries](https://chromium.googlesource.com/chromium/deps/hunspell_dictionaries/+/refs/heads/main/)). hunspell-vi is GPLv2, syllable-only ([README-en](https://raw.githubusercontent.com/1ec5/hunspell-vi/main/dictionaries/README-en.txt)), the same license problem the old ADR 0009 hit. Use the browser's native spellcheck with `lang="vi"` plus a Coach pass for missing or wrong tones, delivered as suggestions. A contenteditable keeps native spellcheck; a canvas loses it.

---

## 7. Export and import

**PDF.** Playwright Chromium `page.pdf()` on a print route that renders the read-only Paper with the same components and CSS, `preferCSSPageSize: true` (Puppeteer documents that the default `false` scales content to the paper: [PDFOptions](https://pptr.dev/api/puppeteer.pdfoptions)), `@page { size: A4; margin: 0 }`, `tagged: true`. Measured above: real text, subset embedded fonts with ToUnicode, NFC Vietnamese out of `pdftotext`. Links: verify with a link-extraction check in S4. Rejected: PDFKit (old app; a second layout engine, which is fine only when you own layout, as gen e did), `@react-pdf/renderer` (second engine; Vietnamese diacritic regression history per `stack-research.md`), Typst (second template language unless the whole product goes the runner-up route).

**DOCX.** The `docx` package (MIT) from the document JSON, not from HTML ([repo](https://github.com/dolanmiu/docx)). A CV has a handful of node types: name, contact, heading, entry with a right tab stop for dates, bullet, paragraph. `html-to-docx` says it "is not a complete solution" ([repo](https://github.com/privateOmega/html-to-docx)). Label the download "editable copy, layout may differ" (W4.16 already says "If a form asks for .docx"). Word will reflow with its own metrics; do not promise one page in DOCX.

**ATS.** Evidence is vendor blogs: Jobscan says columns and nested tables scramble parsers and advises single column, real text, standard headings ([Jobscan](https://www.jobscan.co/blog/resume-tables-columns-ats/)). Gate releases on a reading-order check of the PDF text layer. Keep every template single-column.

**Import (PDF or DOCX CV into the schema).**
- OpenResume parses with pdf.js text items, merges fragments into lines, detects section titles as bold all-caps single lines with a keyword fallback, and scores each field with feature sets. It says it is "designed for single-column English resumes" and gives no accuracy numbers ([parser](https://www.open-resume.com/resume-parser)).
- Reactive Resume imports its own JSON, JSON Resume, LinkedIn export, PDF and Word; readable PDFs work without AI, Word needs an AI provider; it returns source lines beside parsed data so the import can be checked (README, read).
- Recommendation: text layer first (`unpdf` for PDF, `mammoth` for DOCX), then Claude structured output into the CV schema with the raw text attached, then a review screen that shows unplaced lines. Vietnamese headings ("Kinh nghiệm làm việc", "Học vấn", "Kỹ năng") defeat English keyword heuristics, which is why the LLM step is the main path, not a fallback. Scanned PDFs: send the PDF to Claude as a document block. Measure with a 30-CV labelled corpus (S6); no public accuracy data exists.

---

## 8. The recommended architecture

### 8.1 Data model

```ts
type PaperId = string & { readonly brand: "PaperId" }
type BlockId = string & { readonly brand: "BlockId" }
type ChangeId = string & { readonly brand: "ChangeId" }
type RunId = string & { readonly brand: "RunId" }

type Paper = {
  id: PaperId
  ownerId: UserId
  kind: "cv" | "letter"
  title: string
  design: Design
  doc: PaperDoc            // ProseMirror JSON of the schema below, NFC text
  version: number          // collab authority version
  updatedAt: Date
}

type Design = {
  template: "classic" | "modern" | "compact"
  font: FontId             // only Vietnamese-complete faces, see section 6
  size: 10 | 10.5 | 11 | 12          // base pt, rendered as whole px
  density: "roomy" | "normal" | "compact"
  margins: "wide" | "normal" | "narrow"
  page: "A4"               // Letter later, if ever
}

// ProseMirror schema (content expressions)
// cv:      doc     := header section*
// letter:  doc     := block+
// header   := name contact photo?          attrs { id }
// name     := text*                         one line, no marks
// contact  := (text | link)*
// section  := sectionTitle (entry | block)*   attrs { id, kind: "experience" | "education" | "skills" | "projects" | "activities" | "custom" }
// entry    := entryHead block*             attrs { id }
// entryHead:= entryTitle entryDate         title left, date right (tab stop in DOCX)
// block    := paragraph | list
// list     := listItem+                    attrs { id, style: "bullet" | "numbered" | "check", numbering?: "1." | "a." | "i." | "1)" | "1.1." | "A." | "01." }
// listItem := paragraph                    attrs { id, checked?: boolean }
// paragraph:= inline*                      attrs { id, style: "normal" | "title" | "subtitle" | "h1" | "h2" | "h3", align }
// marks: bold, italic, underline, strike, link{href}, color{token}, highlight{token}, font{FontId}, size{px}
// suggestion marks: insertion{changeId, runId}, deletion{changeId, runId}, modification{changeId, runId, ...}

type CoachOp =
  | { op: "replace_text"; blockId: BlockId; expect: string; replace: string }
  | { op: "insert_block"; afterId: BlockId; node: BlockJSON }
  | { op: "delete_block"; blockId: BlockId; expect: string }
  | { op: "move_block"; blockId: BlockId; afterId: BlockId }
  | { op: "set_entry_field"; entryId: BlockId; field: "title" | "date"; expect: string; value: string }

type CoachOpResult =
  | { ok: true; changeId: ChangeId; version: number }
  | { ok: false; reason: "out_of_date" | "no_such_block" | "schema" ; current?: string }

type FitVerdict = { fits: boolean; overflowPx: number; pages: number; measuredBy: "client" | "server"; version: number }
```

Every block-level node has an id, assigned by one plugin on creation and on paste, so Coach can address it. Text is NFC-normalized at the input boundary (paste, import, Coach output, save). Placeholders ("Your name", "Role, company") are decorations, never text.

### 8.2 Engine

Tiptap 3 core (MIT) for the React binding, commands and the toolbar extensions the design needs (text style, font family and size, colour, highlight, alignment, lists, task lists). No paid Tiptap extensions. Custom nodes for header, section, entry. Pin `prosemirror-view` at or above 1.43.0 (composition fixes, and past the 1.42.7 Backspace regression in [tiptap#8626](https://github.com/ueberdosis/tiptap/issues/8626)) and pin every Tiptap and ProseMirror package to exact versions; upgrades re-run the S1 matrix. Tiptap's own input rules and keyboard shortcuts are reviewed one by one against section 6's rules; drop any that rewrites text mid-word. If Tiptap's layer itself causes an S1 failure that raw `prosemirror-view` does not, drop Tiptap and keep ProseMirror: the schema, commands and collab code are ProseMirror either way.

### 8.3 Pages

One sheet, 794 x 1123 CSS px, scaled with CSS `zoom` or `transform` for the zoom select and for phones (#1631's real need). The margin line turns red with "N lines over" when content passes the bottom margin. No live pagination in v1. Letters are one page too. If page 2 becomes a product goal: block-level spacer widget decorations (one widget before the first block that crosses the boundary; `break-inside: avoid` on every block in print CSS so Chromium breaks in the same place), recomputed only for blocks after the edited one and never while composing.

### 8.4 Fit

Client hint per frame, server verdict per save and per export, same template CSS and fonts, whole-pixel metrics, tolerance band from S3. Fit assist steps density, margins, then size. Coach's `check_fit` tool reads the server verdict.

### 8.5 Coach edits and undo

Coach tools run on the server against the authority copy. Each successful op becomes steps that write suggestion marks, appended to the Paper's step log with a new version, and pushed to the open tab over the existing Coach SSE stream or a Paper stream. The tab receives them through `prosemirror-collab`'s `receiveTransaction`, which rebases the person's unconfirmed steps. The tab buffers incoming steps while `view.composing` is true and for one frame after any Backspace, then applies them in order; this is the fix [tiptap PR #8822](https://github.com/ueberdosis/tiptap/pull/8822) proposes for remote Yjs changes. Coach Undo and Keep are themselves ops (`revert_change`, `apply_change`) that go through the same authority. Ctrl+Z covers only the person's own steps. Version history is periodic snapshots of `doc`.

### 8.6 Sync

Postgres: `papers(id, version, doc, design, ...)` and `paper_steps(paper_id, version, client_id, step_json)`, pruned after a snapshot. Client sends unconfirmed steps every 300 to 500 ms; server appends if the version matches, otherwise the client pulls and rebases. Unconfirmed steps also go to IndexedDB so a closed tab does not lose typing. A second tab of the same Paper is a normal collab client. This is the standard ProseMirror collab design ([guide](https://prosemirror.net/docs/guide/#collab)). The old gen e had this part right; it was not the cause of any rewrite.

### 8.7 Export

PDF via Playwright on the print route, queued (pg-boss per `stack-research.md`). DOCX via `docx` from JSON. Download refuses or warns when suggestions are unresolved.

---

## 9. IME test matrix

Scripts (same for every row): **A** "Nguyễn Văn Tuấn, Đại học Bách khoa, thực tập sinh" typed in Telex (`Nguyeenx Vawn Tuaans, Ddaij hojc Bachs khoa, thuwcj taapj sinh`) or VNI; **B** go back into "Tuấn" and change its tone to "Tuần"; **C** "dd", Enter, "d" (the [quill#3036](https://github.com/slab/quill/issues/3036) case); **D** select "Bách khoa" and type over it. Each script runs twice: once alone, once while the spike lands a Coach step in another block every 3 s and once in the same block.

Pass for every row: exact text, stored NFC, no lost, doubled or misplaced characters, caret stays put, no stray U+00A0, one Ctrl+Z removes one word, the candidate window (where there is one) sits at the caret, a Coach step in the same block waits for the word to finish and then lands without moving the caret.

| # | OS | Input method | Browsers | Model | Hardware |
|---|---|---|---|---|---|
| 1 | macOS | built-in Telex, VNI, Simple Telex | Safari, Chrome, Firefox | composition | the owner's Mac |
| 2 | macOS | OpenKey (backspace mode, and "send per keystroke"), GoTiengViet | Safari, Chrome | backspace-replace | real Mac (needs Accessibility permission) |
| 3 | Windows 11 | built-in Vietnamese Telex | Chrome, Edge, Firefox | composition | real PC |
| 4 | Windows 11 | Unikey 4.6 Telex and VNI, "dựng sẵn" and "tổ hợp" | Chrome, Edge, Firefox | backspace-replace | **real PC, highest priority** |
| 5 | Windows 11 | EVKey default and "Use clipboard to send key" | Chrome, Edge | backspace-replace | real PC |
| 6 | Windows 11 | Unikey | Chrome: the title field and any autocomplete input | backspace-replace | real PC |
| 7 | iPhone | Apple Vietnamese Telex and VNI, autocorrect on | Safari, and one in-app webview (Zalo or Messenger) | composition per word | real iPhone |
| 8 | Android | Gboard Telex, Laban Key, Samsung Keyboard | Chrome, and one in-app webview | composition per word | real Pixel-class and real Samsung |
| 9 | Linux | ibus-unikey | Chrome, Firefox | mixed | VM is fine, low priority |
| 10 | any | paste from Word, Google Docs, a PDF, an NFD macOS file name | all desktop | n/a | any |

Rows 1, 4, 7 and 8 are the gate. Rows 2, 3, 5 and 6 must pass before launch. Emulators and Playwright do not count for rows 1 to 8: Playwright's `keyboard.insertText` and synthetic composition events do not reproduce how an IME drives the DOM. Students in Vietnam mostly type on Windows laptops with Unikey or EVKey and on Android phones (a **guess**, worth checking with ten users), so row 4 and row 8 are the most likely failure points that matter.

---

## 10. De-risking spikes, in order, before the full editor

Each spike is throwaway code outside the product repo, ends in a written pass or fail, and blocks the next. Order follows risk: the thing that killed gen e is first.

| # | Spike | Build | Pass predicate | If it fails |
|---|---|---|---|---|
| S1 | Vietnamese input on the real engine | Tiptap 3 sheet (exact pinned versions, `prosemirror-view` 1.44.0) with the CV schema, block ids, a suggestion mark, and a timer that lands a Coach step in another block every 3 s. Hosted on a public URL so phones can open it. | Every row of the section 9 matrix on real hardware: 3 fixed scripts (100 words, mixed tones, edits mid-word) with zero lost, doubled or misplaced characters; stored text is NFC; one Ctrl+Z removes one word; no caret jump when the remote step lands; candidate window at the caret. | Diagnose per row. If a row cannot be fixed in 3 days and it is macOS Telex, Unikey or EVKey in Chrome, or a phone keyboard: switch to the runner-up. |
| S2 | Coach suggestions and undo | Same sheet. Server applies `replace_text` and `insert_block` ops as suggestion marks via `prosemirror-collab`; client types concurrently. | A fixed-seed property test: 1,000 runs of random person edits interleaved with Coach ops, then `revert(changeId)` restores the exact text the person would have without that change; `apply` yields the replaced text; no op ever corrupts a block it did not name. Ctrl+Z never undoes a Coach step. | Write the marks in-house (about a day per `stack-research.md`) or drop suggestions for direct writes plus snapshot undo. |
| S3 | Fit parity | 30-CV corpus (Vietnamese and English, 10 of them tuned to within 2 lines of the bottom). Measure in Chrome, Safari and Firefox on macOS, Chrome and Edge on Windows, iOS Safari, against server Playwright PDF page count. | Verdict agreement 100% outside a tolerance band; band at most one line (20 px); PDF page count equals server verdict 100%. | Widen the band to "Almost full", or move to the runner-up where the preview is the export. |
| S4 | Export quality | Print route PDF and `docx` output of the corpus. | `pdftotext`, `pdf.js` and one ATS-style parser read every word in reading order, NFC, with bullets and links; fonts embedded; DOCX opens in Word, Google Docs and LibreOffice with headings, bullets and right-aligned dates. | Fix CSS (real bullet glyphs, no CSS-generated text) before blaming the engine. |
| S5 | Keystroke cost | The sheet with a full two-page-overflow CV and all plugins on, 4x CPU throttle in Chrome and a mid-range Android phone. | Keydown to next frame p95 under 16 ms and within 2 ms of a bare contenteditable measured the same way (the old ADR's bar was 1.5 ms of a bare textarea; gen d measured 200 ms). | Cut plugin work from the keystroke path, then re-measure. |
| S6 | Import | Text extraction plus Claude structured output on 30 labelled CVs. | Every source line is placed or listed as unplaced; field accuracy measured and written down; no invented content. | Keep the review screen as the safety net; never import silently. |

Only after S1 to S5 pass does the full editor (menus, styles, fonts, lists, templates, chat panel) get built. S6 can run in parallel.

---

## 11. Runner-up and when to switch

**Runner-up: structured fields, rendered-truth page.** The Paper is typed data (the same `section`, `entry`, `bullet` shapes as JSON). Each field is edited in a native input or a tiny single-block editor placed over its spot on the page; the page itself is the export renderer's output (Chromium print route as an image, or Typst or Forme as Reactive Resume v6 does). Fit and PDF agree by construction, Vietnamese input is ordinary form input, and Coach edits are `{path, before, after}` proposals.

It loses: typing straight on a Google Docs page, selection across blocks, per-selection fonts and colours, and the "feels like Docs" core of the design.

**Switch when any of these is true:**
- S1 fails for macOS Telex in Chrome or Safari, Unikey or EVKey in Chrome or Edge, iOS Vietnamese, or Gboard or Laban Key, and three days of diagnosis do not fix it.
- S3 shows fit disagreement wider than one line on the corpus after the CSS is pixel-snapped.
- S2 shows suggestion marks corrupting text under concurrent typing and the in-house version fails too.
- First user tests show Vietnamese students do not use free formatting and prefer picking templates (a product signal, not an engine one).

**Do not switch to:** a canvas or hidden-input engine (old gen e), Yjs (old gen b and d), Word-as-source (old gen c), or paid Tiptap Pages (beta, infinite-loop hard limit, no print).

---

## 12. Open product decisions this research cannot settle

1. Pending Coach suggestions when the panel closes: auto-keep, or stay pending (W4.1 vs W4.3).
2. Whether Vietnamese CV photos are in scope (common in Vietnamese CVs; the design shows none). A header `photo` slot is cheap; free-floating images are not.
3. Whether page 2 exists at all for CVs. The recommendation assumes no.
4. Which fonts the Font menu offers (W4.7 lists Comic Sans, Lobster, Amatic SC, Calibri, Consolas). Only Vietnamese-complete, licensable faces should ship.
