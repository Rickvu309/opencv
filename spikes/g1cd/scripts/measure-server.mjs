import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { printDocument } from "../src/print-html.js";
import { fontsReady, measureLoaded, verdictOf } from "../src/measure.js";
import { serve } from "./serve.mjs";

const SERVER_CHROMIUM_ARGS = ["--font-render-hinting=none"];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corpus = JSON.parse(fs.readFileSync(path.join(root, "corpus/corpus.json"), "utf8"));
const pdfDir = path.join(root, "out/pdf");
fs.mkdirSync(pdfDir, { recursive: true });

const srv = await serve(path.join(root, "dist"));
const browser = await chromium.launch({ args: SERVER_CHROMIUM_ARGS });
console.log(`server chromium ${browser.version()} args ${SERVER_CHROMIUM_ARGS.join(" ")}`);
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
const verdicts = [];

for (const cv of corpus) {
  await page.setContent(printDocument(cv.doc, { baseHref: srv.url }));
  await page.emulateMedia({ media: "screen" });
  const screen = await page.evaluate(async ([ms, fr]) => {
    const { measureLoaded: m, fontsReady: f } = await import(ms);
    void fr;
    await f(window);
    return m(window);
  }, [srv.url + "measure.js", null]);
  await page.emulateMedia({ media: "print" });
  const print = await page.evaluate(async (ms) => {
    const { measureLoaded: m, fontsReady: f } = await import(ms);
    const fonts = await f(window);
    return { ...m(window), fonts };
  }, srv.url + "measure.js");
  const pdf = await page.pdf({ preferCSSPageSize: true, tagged: true, printBackground: true });
  const file = path.join(pdfDir, `${cv.id}.pdf`);
  fs.writeFileSync(file, pdf);
  const info = execFileSync("pdfinfo", [file], { encoding: "utf8" });
  const pdfPages = Number(info.match(/^Pages:\s+(\d+)/m)[1]);
  const pageSize = info.match(/^Page size:\s+(.+)$/m)[1];
  const v = verdictOf(print.height, print.limit, print.lh);
  verdicts.push({
    id: cv.id,
    class: cv.class,
    height: Number(print.height.toFixed(2)),
    screenHeight: Number(screen.height.toFixed(2)),
    limit: print.limit,
    lh: print.lh,
    ...v,
    pdfPages,
    pdfFits: pdfPages === 1,
    pdfAgrees: pdfPages === 1 === v.fits,
    pageSize,
    fontErrors: print.fonts.errors,
  });
}
await browser.close();
srv.close();

fs.writeFileSync(path.join(root, "out/server-verdicts.json"), JSON.stringify(verdicts, null, 1) + "\n");
const bad = verdicts.filter((v) => !v.pdfAgrees);
const screenPrint = verdicts.filter((v) => v.height !== v.screenHeight);
console.log(`server verdicts: ${verdicts.length}, fit ${verdicts.filter((v) => v.fits).length}, over ${verdicts.filter((v) => !v.fits).length}`);
console.log(`PDF page count equals server verdict: ${verdicts.length - bad.length}/${verdicts.length}`, bad.map((b) => b.id).join(" "));
console.log(`Chromium print height equals screen height: ${verdicts.length - screenPrint.length}/${verdicts.length}`, screenPrint.map((b) => `${b.id}:${b.screenHeight}/${b.height}`).join(" "));
process.exitCode = bad.length ? 1 : 0;
