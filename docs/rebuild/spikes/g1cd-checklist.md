# G1c and G1d operator checklist

About 15 minutes. You need the Mac, the Windows PC, an iPhone, Word and a Google account.

Sheet: https://rickvu309.github.io/opencv/g1cd/

## Fit parity, rows 1 to 6

For each row, open the sheet in that browser, type the row's label in "Device and browser", press **Measure all** and wait for "Done" (under a minute). Read the bold line under the buttons, then press **Copy results** and paste the JSON back into the chat with the row number. If Copy is blocked, long-press the box at the bottom and copy from there.

| Row | Device     | Browser | Label to type    |
| --- | ---------- | ------- | ---------------- |
| 1   | Mac        | Safari  | `mac safari`     |
| 2   | Mac        | Chrome  | `mac chrome`     |
| 3   | Mac        | Firefox | `mac firefox`    |
| 4   | Windows PC | Chrome  | `windows chrome` |
| 5   | Windows PC | Edge    | `windows edge`   |
| 6   | iPhone     | Safari  | `iphone safari`  |

A row passes when the bold line starts with "PASS". "Disagreements inside the 20px band" are allowed. Anything "Outside the band", or any font error, fails the row. Paste the JSON even when a row fails.

The root saves each paste as `spikes/g1cd/out/devices/<label>.json` and runs `node scripts/compare.mjs`.

## Word export, rows 7 and 8

Download these four files from the "Word export check" list at the bottom of the sheet. Together they cover both languages and both fonts:

- `cv-03.docx`: Vietnamese, Inter
- `cv-04.docx`: Vietnamese, Be Vietnam Pro
- `cv-18.docx`: English, Be Vietnam Pro
- `cv-19.docx`: English, Inter

| Row | App                   | How to open                                                                |
| --- | --------------------- | -------------------------------------------------------------------------- |
| 7   | Word (Windows or Mac) | Double-click the file. If it opens in Protected View, press Enable Editing |
| 8   | Google Docs           | drive.google.com, New, File upload, then open the file with Google Docs    |

For each file, check these five things and note any that fail:

1. **Headings.** The name, each uppercase section title and each job or school title are headings. In Word, open View, Navigation Pane. In Google Docs, open View, Show outline. Each should list them.
2. **Bullets.** The bullet points are a real list. Click inside one, and the Bullets button on the toolbar shows as on.
3. **Right-aligned dates.** Each date sits on the same line as its title, flush with the right margin.
4. **Vietnamese text.** Diacritics look right in cv-03 and cv-04, for example the section title "KINH NGHIỆM LÀM VIỆC", with no boxes or split letters. A different font from the PDF is fine.
5. **Links.** The email and portfolio links open when you Ctrl-click (Windows) or Cmd-click (Mac) in Word, or click in Google Docs.

Reply with, for example: "Row 7 Word: all five pass for all four files", or name the file and the check that failed. A screenshot of one file with the outline open is enough evidence.
