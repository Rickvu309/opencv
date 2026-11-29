import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareRun, BAND_PX } from "../src/compare.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = JSON.parse(fs.readFileSync(path.join(root, "out/server-verdicts.json"), "utf8"));
const build = JSON.parse(fs.readFileSync(path.join(root, "dist/build.json"), "utf8"));
const runs = [];
for (const dir of ["out/engines", "out/devices"]) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).filter((f) => f.endsWith(".json")).sort()) {
    const run = JSON.parse(fs.readFileSync(path.join(abs, f), "utf8"));
    const c = compareRun(server, run);
    const corpusMatches = run.corpusSha256 === build.corpusSha256;
    runs.push({ file: `${dir}/${f}`, label: run.label ?? run.env?.userAgent, proxy: dir === "out/engines", corpusMatches, ...c, pass: c.pass && corpusMatches });
  }
}
const pdfAgree = server.filter((s) => s.pdfAgrees).length;
const summary = {
  bandPx: BAND_PX,
  serverCvs: server.length,
  pdfPageCountEqualsVerdict: `${pdfAgree}/${server.length}`,
  serverDistancePx: server.map((s) => ({ id: s.id, class: s.class, d: Number((s.height - s.limit).toFixed(2)) })),
  runs,
};
fs.writeFileSync(path.join(root, "out/compare.json"), JSON.stringify(summary, null, 1) + "\n");
console.log(`band ${BAND_PX}px. PDF page count equals server verdict ${summary.pdfPageCountEqualsVerdict}`);
for (const r of runs)
  console.log(
    `${r.pass ? "PASS" : "FAIL"} ${r.file}: agree ${r.agree}/${r.measured}, in-band disagreements [${r.disagreeInBand}], outside band [${r.disagreeOutsideBand}], exact height ${r.exactHeight}/${r.measured}, max |delta| ${r.maxAbsDeltaPx}px, font errors [${r.fontErrorCvs}], corpus ${r.corpusMatches ? "matches" : "MISMATCH"}`,
  );
