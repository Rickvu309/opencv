import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IMAGE = "g1cd-tools:1";
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", cwd: root, ...opts });

if (!process.env.G1CD_IN_DOCKER) {
  if (!fs.existsSync(path.join(root, "node_modules"))) sh("npm", ["ci", "--no-audit", "--no-fund"], { env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1" } });
  sh("docker", ["build", "-q", "-t", IMAGE, "docker"]);
  const uid = `${process.getuid()}:${process.getgid()}`;
  sh("docker", ["run", "--rm", "--name", "g1cd-run", "--ipc=host", "-u", uid, "-e", "HOME=/tmp", "-e", "G1CD_IN_DOCKER=1", "-v", `${root}:/w`, "-w", "/w", IMAGE, "node", "scripts/run-all.mjs"]);
  process.exit(0);
}

for (const step of ["build-web", "measure-server", "build-docx", "build-web", "measure-engines", "render-variants", "compare", "export-check"]) {
  console.log(`== ${step}`);
  sh("node", [`scripts/${step}.mjs`]);
}

const cmp = JSON.parse(fs.readFileSync(path.join(root, "out/compare.json"), "utf8"));
const ex = JSON.parse(fs.readFileSync(path.join(root, "out/export-check.json"), "utf8")).summary.baseline;
const proxy = cmp.runs.filter((r) => r.proxy);
const full = (t) => t.split("/")[0] === t.split("/")[1];
const gate = {
  g1c: {
    pdfPageCountEqualsVerdict: cmp.pdfPageCountEqualsVerdict,
    linuxProxyEnginesOutsideBand: Object.fromEntries(proxy.map((r) => [r.file, r.disagreeOutsideBand])),
    deviceRuns: cmp.runs.filter((r) => !r.proxy).map((r) => ({ file: r.file, label: r.label, pass: r.pass })),
  },
  g1d: {
    pdftotextReadingOrder: ex.pdftotextExact,
    pdfjsReadingOrder: ex.pdfjsExact,
    pdfminerReadingOrder: ex.pdfminerExact,
    nfc: ex.nfcAll,
    links: ex.linksMatch,
    fontsEmbedded: ex.fontsEmbedded,
    docxLibreOffice: `${ex.loHeadingsBulletsLinks} headings, bullets and links; ${ex.loDatesRightAligned} right-aligned dates; ${ex.loText} text`,
    pdfClausePass: [ex.pdftotextExact, ex.pdfjsExact, ex.pdfminerExact, ex.nfcAll, ex.linksMatch, ex.fontsEmbedded].every(full),
  },
};
fs.writeFileSync(path.join(root, "out/gate.json"), JSON.stringify(gate, null, 1) + "\n");
console.log(JSON.stringify(gate, null, 1));
