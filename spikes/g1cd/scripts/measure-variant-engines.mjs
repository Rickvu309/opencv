// Fit parity for the right-aligned date variants: each engine's verdict against the server's baseline verdict.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import { printDocument } from "../src/print-html.js";
import { verdictOf } from "../src/measure.js";
import { serve } from "./serve.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const names = (process.env.G1CD_VARIANTS ?? "nobreak-date-tab,nobreak-date-enfill").split(",");
const corpus = JSON.parse(fs.readFileSync(path.join(root, "corpus/corpus.json"), "utf8"));
const server = new Map(JSON.parse(fs.readFileSync(path.join(root, "out/server-verdicts.json"), "utf8")).map((s) => [s.id, s]));
const srv = await serve(path.join(root, "dist"));
const ENGINES = [
  ["chromium", chromium, ["--font-render-hinting=none"]],
  ["firefox", firefox, []],
  ["webkit", webkit, []],
];
const VARIANTS = {
  "nobreak-date-tab": { nobreak: true, css: ["date-tab"] },
  "nobreak-date-enfill": { nobreak: true, css: ["date-enfill"] },
};
const report = {};

for (const [engine, type, args] of ENGINES) {
  const browser = await type.launch({ args });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
  for (const name of names) {
    const rows = [];
    for (const cv of corpus) {
      await page.setContent(printDocument(cv.doc, { baseHref: srv.url, ...VARIANTS[name] }));
      const m = await page.evaluate(async (ms) => {
        const mod = await import(ms);
        await mod.fontsReady(window);
        mod.fillDateGaps(window);
        return mod.measureLoaded(window);
      }, srv.url + "measure.js");
      const v = verdictOf(m.height, m.limit, m.lh);
      const base = server.get(cv.id);
      rows.push({ id: cv.id, height: m.height, deltaPx: m.height - base.height, fits: v.fits, agrees: v.fits === base.fits });
    }
    report[name] ??= {};
    report[name][engine] = {
      version: browser.version(),
      agree: `${rows.filter((r) => r.agrees).length}/30`,
      heightChanged: rows.filter((r) => r.deltaPx !== 0).map((r) => `${r.id}:${r.deltaPx}`),
    };
    console.log(`${name} ${engine}: agree ${report[name][engine].agree}, height changed [${report[name][engine].heightChanged}]`);
  }
  await browser.close();
}
srv.close();
fs.writeFileSync(path.join(root, "out/variants/engines.json"), JSON.stringify(report, null, 1) + "\n");
