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
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corpus = JSON.parse(fs.readFileSync(path.join(root, "corpus/corpus.json"), "utf8"));
const server = new Map(JSON.parse(fs.readFileSync(path.join(root, "out/server-verdicts.json"), "utf8")).map((s) => [s.id, s]));
const srv = await serve(path.join(root, "dist"));
const browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
const summary = {};

for (const [name, opts] of Object.entries(VARIANTS)) {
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
      return mod.measureLoaded(window);
    }, srv.url + "measure.js");
    fs.writeFileSync(path.join(dir, `${cv.id}.pdf`), await page.pdf({ preferCSSPageSize: true, tagged: true, printBackground: true }));
    const v = verdictOf(m.height, m.limit, m.lh);
    const base = server.get(cv.id);
    rows.push({ id: cv.id, height: m.height, baseHeight: base.height, deltaPx: m.height - base.height, fits: v.fits, baseFits: base.fits });
  }
  summary[name] = { heightChanged: rows.filter((r) => r.deltaPx !== 0).map((r) => `${r.id}:${r.deltaPx > 0 ? "+" : ""}${r.deltaPx}`), verdictFlipped: rows.filter((r) => r.fits !== r.baseFits).map((r) => r.id), rows };
  console.log(`variant ${name}: height changed ${summary[name].heightChanged.length}/30 [${summary[name].heightChanged}], verdict flipped [${summary[name].verdictFlipped}]`);
}
await browser.close();
srv.close();
fs.writeFileSync(path.join(root, "out/variants/fit-effect.json"), JSON.stringify(summary, null, 1) + "\n");
