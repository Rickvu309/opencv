import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { printDocument } from "../src/print-html.js";
import { verdictOf } from "../src/measure.js";
import { serve } from "./serve.mjs";

export const VARIANTS = {
  "nobreak": { nobreak: true },
  "nobreak-date-inline": { nobreak: true, css: ["date-inline"] },
  "nobreak-date-filler": { nobreak: true, css: ["date-filler"] },
  "nobreak-date-justify": { nobreak: true, css: ["date-justify"] },
  "nobreak-date-float": { nobreak: true, css: ["date-float"] },
  "nobreak-date-table": { nobreak: true, css: ["date-table"] },
  "nobreak-date-tab": { nobreak: true, css: ["date-tab"] },
  "nobreak-date-enfill": { nobreak: true, css: ["date-enfill"] },
  "nobreak-head-lift": { nobreak: true, css: ["head-lift"] },
  "nobreak-date-filler-head-lift": { nobreak: true, css: ["date-filler", "head-lift"] },
};
const only = process.env.G1CD_VARIANTS?.split(",");

// Where each entry's date sits: its right edge against the content edge, and its vertical middle inside the title's first line.
// The middle, not the top, because an inline date's box is the font's content area, shorter than the line box a flex item gets.
const DATE_PLACE = () => {
  const c = document.getElementById("content").getBoundingClientRect();
  const lh = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--lh"));
  return [...document.querySelectorAll(".head")].map((h) => {
    const d = h.querySelector(".date").getBoundingClientRect();
    const t = h.querySelector("h3").getClientRects()[0];
    const mid = d.top + d.height / 2 - t.top;
    return { edge: +(c.right - d.right).toFixed(2), onTitleLine: mid > 0 && mid < lh };
  });
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corpus = JSON.parse(fs.readFileSync(path.join(root, "corpus/corpus.json"), "utf8"));
const server = new Map(JSON.parse(fs.readFileSync(path.join(root, "out/server-verdicts.json"), "utf8")).map((s) => [s.id, s]));
const srv = await serve(path.join(root, "dist"));
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
const fitFile = path.join(root, "out/variants/fit-effect.json");
const summary = only && fs.existsSync(fitFile) ? JSON.parse(fs.readFileSync(fitFile, "utf8")) : {};

for (const [name, opts] of Object.entries(VARIANTS).filter(([n]) => !only || only.includes(n))) {
  const dir = path.join(root, "out/variants", name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const rows = [];
  for (const cv of corpus) {
    await page.setContent(printDocument(cv.doc, { baseHref: srv.url, ...opts }));
    await page.emulateMedia({ media: "print" });
    const m = await page.evaluate(async (ms) => {
      const mod = await import(ms);
      await mod.fontsReady(window);
      mod.fillDateGaps(window);
      return mod.measureLoaded(window);
    }, srv.url + "measure.js");
    const place = await page.evaluate(DATE_PLACE);
    fs.writeFileSync(path.join(dir, `${cv.id}.pdf`), await page.pdf({ preferCSSPageSize: true, tagged: true, printBackground: true }));
    const v = verdictOf(m.height, m.limit, m.lh);
    const base = server.get(cv.id);
    rows.push({ id: cv.id, height: m.height, baseHeight: base.height, deltaPx: m.height - base.height, fits: v.fits, baseFits: base.fits, dates: place.length, datesAtEdge: place.filter((p) => Math.abs(p.edge) <= 0.5 && p.onTitleLine).length });
  }
  const dates = rows.reduce((a, r) => a + r.dates, 0);
  const atEdge = rows.reduce((a, r) => a + r.datesAtEdge, 0);
  summary[name] = { datesRightAlignedOnTitleLine: `${atEdge}/${dates}`, heightChanged: rows.filter((r) => r.deltaPx !== 0).map((r) => `${r.id}:${r.deltaPx > 0 ? "+" : ""}${r.deltaPx}`), verdictFlipped: rows.filter((r) => r.fits !== r.baseFits).map((r) => r.id), rows };
  console.log(`variant ${name}: dates right-aligned on the title line ${summary[name].datesRightAlignedOnTitleLine}, height changed ${summary[name].heightChanged.length}/30 [${summary[name].heightChanged}], verdict flipped [${summary[name].verdictFlipped}]`);
}
await browser.close();
srv.close();
fs.writeFileSync(fitFile, JSON.stringify(summary, null, 1) + "\n");
