import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { expectedWords } from "../src/print-html.js";
import { docxExpect } from "../src/docx.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corpus = JSON.parse(fs.readFileSync(path.join(root, "corpus/corpus.json"), "utf8"));
const out = (p) => path.join(root, "out", p);
const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] });
const tokens = (s) => s.split(/\s+/).filter(Boolean);

function diff(want, got) {
  const n = want.length;
  const m = got.length;
  const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = want[i] === got[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const missing = [];
  const extra = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (want[i] === got[j]) (i++, j++);
    else if (t[i + 1][j] >= t[i][j + 1]) missing.push(want[i++]);
    else extra.push(got[j++]);
  }
  while (i < n) missing.push(want[i++]);
  while (j < m) extra.push(got[j++]);
  return { exactOrder: n === m && missing.length === 0 && extra.length === 0, lcs: t[0][0], missing, extra };
}

function entryHeads(doc) {
  const text = (x) => (typeof x === "string" ? x : x.map((r) => (typeof r === "string" ? r : r.text)).join(""));
  return doc.sections.flatMap((s) => s.children.filter((c) => c.type === "entry").map((c) => ({ title: tokens(text(c.title).normalize("NFC")), date: tokens(c.date.normalize("NFC")) })));
}

const at = (arr, i, seq) => seq.every((t, k) => arr[i + k] === t);

function settleDates(got, heads) {
  const out = [...got];
  let cursor = 0;
  let moved = 0;
  for (const h of heads) {
    let i = cursor;
    while (i < out.length && !at(out, i, h.title.slice(0, 1))) i++;
    if (i >= out.length) continue;
    const end = i + h.title.length;
    for (let j = i + 1; j < end; j++) {
      if (!at(out, j, h.date)) continue;
      const rest = out.slice(j + h.date.length);
      if (!at(rest, 0, h.title.slice(j - i))) continue;
      out.splice(j, h.date.length);
      out.splice(i + h.title.length, 0, ...h.date);
      moved++;
      break;
    }
    cursor = i + 1;
  }
  return { tokens: out, moved };
}

function textCheck(raw, want, heads) {
  const nfc = raw === raw.normalize("NFC");
  const got = tokens(raw.normalize("NFC"));
  const strict = diff(want, got);
  const settled = heads ? settleDates(got, heads) : { tokens: got, moved: 0 };
  const d = diff(want, settled.tokens);
  return {
    nfc,
    strictOrder: strict.exactOrder,
    datesAfterFirstTitleLine: settled.moved,
    exactOrder: d.exactOrder,
    charsInOrder: want.join("") === settled.tokens.join(""),
    lcs: d.lcs,
    missing: d.missing,
    extra: d.extra,
    pass: nfc && d.exactOrder,
  };
}

async function pdfjsRead(file) {
  const task = pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  let text = "";
  const links = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    for (const it of tc.items) text += it.str + (it.hasEOL ? "\n" : "");
    text += "\n";
    for (const a of await page.getAnnotations()) if (a.subtype === "Link" && a.url) links.push(a.url);
  }
  await task.destroy();
  return { text, links };
}

function fontsCheck(file) {
  const rows = run("pdffonts", [file]).trim().split("\n").slice(2).map((l) => {
    const c = l.trim().split(/\s+/);
    return { name: c[0], emb: c.at(-5), sub: c.at(-4), uni: c.at(-3) };
  });
  return { count: rows.length, notEmbedded: rows.filter((r) => r.emb !== "yes").map((r) => r.name), noToUnicode: rows.filter((r) => r.uni !== "yes").map((r) => r.name), names: [...new Set(rows.map((r) => r.name.replace(/^[A-Z]{6}\+/, "")))] };
}

const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

function docxXml(file, exp) {
  const xml = run("unzip", ["-p", file, "word/document.xml"]);
  const count = (re) => (xml.match(re) || []).length;
  const rels = run("unzip", ["-p", file, "word/_rels/document.xml.rels"]);
  const targets = [...rels.matchAll(/Target="([^"]+)"\s+TargetMode="External"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const r = {
    heading1: count(/<w:pStyle w:val="Heading1"\/>/g),
    heading2: count(/<w:pStyle w:val="Heading2"\/>/g),
    heading3: count(/<w:pStyle w:val="Heading3"\/>/g),
    bulletParas: count(/<w:numPr>/g),
    rightTabs: count(/<w:tab w:val="right"/g),
    hyperlinks: count(/<w:hyperlink /g),
    linkTargets: targets,
  };
  r.pass = r.heading1 === 1 && r.heading2 === exp.sections && r.heading3 === exp.entries && r.bulletParas === exp.bullets && r.rightTabs === exp.entries && sameSet(targets, exp.links);
  return r;
}

function loOdt(file, exp) {
  const xml = run("unzip", ["-p", file, "content.xml"]);
  const count = (re) => (xml.match(re) || []).length;
  const hrefs = [...xml.matchAll(/<text:a [^>]*xlink:href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const r = {
    outline1: count(/<text:h [^>]*text:outline-level="1"/g),
    outline2: count(/<text:h [^>]*text:outline-level="2"/g),
    outline3: count(/<text:h [^>]*text:outline-level="3"/g),
    listItems: count(/<text:list-item[\s>]/g),
    tabs: count(/<text:tab\/>/g),
    hrefs: [...new Set(hrefs)],
  };
  r.pass = r.outline1 === 1 && r.outline2 === exp.sections && r.outline3 === exp.entries && r.listItems === exp.bullets && r.tabs >= exp.entries && sameSet(r.hrefs, [...new Set(exp.links)]);
  return r;
}

function loDates(pdf, cv) {
  const xml = run("pdftotext", ["-bbox-layout", pdf, "-"]);
  const pageW = Number(xml.match(/<page width="([\d.]+)"/)[1]);
  const rightPt = ((794 - layoutPad(cv)) * 72) / 96;
  const lines = [...xml.matchAll(/<line xMin="[\d.]+" yMin="[\d.]+" xMax="([\d.]+)" yMax="[\d.]+">([\s\S]*?)<\/line>/g)].map((m) => ({
    xMax: Number(m[1]),
    text: [...m[2].matchAll(/>([^<]*)<\/word>/g)].map((w) => w[1]).join(" "),
  }));
  const dates = cv.doc.sections.flatMap((s) => s.children.filter((c) => c.type === "entry").map((c) => c.date));
  const found = dates.map((d) => {
    const l = lines.find((x) => x.text.endsWith(d.replace(/&/g, "&amp;")));
    return { date: d, xMax: l?.xMax ?? null, gapPt: l ? Number((rightPt - l.xMax).toFixed(2)) : null };
  });
  return { pageW, rightEdgePt: Number(rightPt.toFixed(2)), dates: found, pass: found.every((f) => f.gapPt !== null && Math.abs(f.gapPt) <= 1.5) };
}

const PAD_X = { wide: 96, normal: 88, narrow: 72 };
const layoutPad = (cv) => PAD_X[cv.doc.design.margins];

async function checkPdf(pdf, cv) {
  const want = expectedWords(cv.doc);
  const heads = entryHeads(cv.doc);
  const js = await pdfjsRead(pdf);
  const wantLinks = [...new Set(docxExpect(cv.doc).links)];
  const fonts = fontsCheck(pdf);
  return {
    words: want.length,
    pdftotext: textCheck(run("pdftotext", ["-enc", "UTF-8", pdf, "-"]), want, heads),
    pdfjs: textCheck(js.text, want, heads),
    pdfminer: textCheck(run("pdf2txt.py", [pdf]), want, heads),
    links: { want: wantLinks, pdfjs: [...new Set(js.links)], pass: sameSet(new Set(js.links), wantLinks) },
    fonts: { ...fonts, pass: fonts.count > 0 && !fonts.notEmbedded.length && !fonts.noToUnicode.length },
  };
}

const short = (c) => ({ ...c, missing: c.missing.slice(0, 12), extra: c.extra.slice(0, 12) });
const shorten = (r) => {
  for (const k of ["pdftotext", "pdfjs", "pdfminer"]) r[k] = short(r[k]);
  return r;
};

fs.rmSync(out("docx-lo"), { recursive: true, force: true });
fs.mkdirSync(out("docx-lo"), { recursive: true });
const docxFiles = corpus.map((cv) => out(`docx/${cv.id}.docx`));
const lo = (target) => ["-env:UserInstallation=file:///tmp/lo-profile", "--headless", "--norestore", "--convert-to", target, "--outdir", out("docx-lo"), ...docxFiles];
const quiet = (args) => execFileSync("soffice", args, { stdio: "ignore" });
quiet(lo("pdf"));
quiet(lo("odt"));
quiet(lo("txt:Text (encoded):UTF8"));

const results = [];
for (const cv of corpus) {
  const exp = docxExpect(cv.doc);
  const loPdf = out(`docx-lo/${cv.id}.pdf`);
  const loTxt = fs.readFileSync(out(`docx-lo/${cv.id}.txt`), "utf8").replace(/^\uFEFF/, "");
  const wantNoBullets = expectedWords(cv.doc).filter((t) => t !== "•");
  const r = shorten({ id: cv.id, lang: cv.doc.lang, font: cv.doc.design.font, ...(await checkPdf(out(`pdf/${cv.id}.pdf`), cv)) });
  r.docx = {
    xml: docxXml(out(`docx/${cv.id}.docx`), exp),
    libreoffice: {
      pages: Number(run("pdfinfo", [loPdf]).match(/^Pages:\s+(\d+)/m)[1]),
      text: short(textCheck(loTxt.replace(/^\s*•\s/gm, ""), wantNoBullets, entryHeads(cv.doc))),
      odt: loOdt(out(`docx-lo/${cv.id}.odt`), exp),
      dates: loDates(loPdf, cv),
    },
  };
  results.push(r);
}

const variants = {};
const vroot = out("variants");
for (const name of fs.existsSync(vroot) ? fs.readdirSync(vroot).filter((d) => fs.statSync(path.join(vroot, d)).isDirectory()).sort() : []) {
  variants[name] = [];
  for (const cv of corpus) variants[name].push(shorten({ id: cv.id, ...(await checkPdf(path.join(vroot, name, `${cv.id}.pdf`), cv)) }));
}

const tallyOf = (rows, f) => `${rows.filter(f).length}/${rows.length}`;
const pdfTally = (rows) => ({
  pdftotextExact: tallyOf(rows, (r) => r.pdftotext.pass),
  pdftotextStrictOrder: tallyOf(rows, (r) => r.pdftotext.strictOrder),
  pdftotextCharsInOrder: tallyOf(rows, (r) => r.pdftotext.charsInOrder),
  pdfjsExact: tallyOf(rows, (r) => r.pdfjs.pass),
  pdfjsCharsInOrder: tallyOf(rows, (r) => r.pdfjs.charsInOrder),
  pdfminerExact: tallyOf(rows, (r) => r.pdfminer.pass),
  pdfminerCharsInOrder: tallyOf(rows, (r) => r.pdfminer.charsInOrder),
  nfcAll: tallyOf(rows, (r) => r.pdftotext.nfc && r.pdfjs.nfc && r.pdfminer.nfc),
  linksMatch: tallyOf(rows, (r) => r.links.pass),
  fontsEmbedded: tallyOf(rows, (r) => r.fonts.pass),
});
const summary = {
  tools: {
    soffice: run("soffice", ["--version"]).trim(),
    pdfjs: pdfjs.version,
    pdfminer: run("python3", ["-c", "import pdfminer;print(pdfminer.__version__)"]).trim(),
    poppler: execFileSync("bash", ["-c", "pdftotext -v 2>&1 | head -1"], { encoding: "utf8" }).trim(),
  },
  baseline: {
    ...pdfTally(results),
    docxXml: tallyOf(results, (r) => r.docx.xml.pass),
    loText: tallyOf(results, (r) => r.docx.libreoffice.text.pass),
    loHeadingsBulletsLinks: tallyOf(results, (r) => r.docx.libreoffice.odt.pass),
    loDatesRightAligned: tallyOf(results, (r) => r.docx.libreoffice.dates.pass),
  },
  variants: Object.fromEntries(Object.entries(variants).map(([k, rows]) => [k, pdfTally(rows)])),
};
fs.writeFileSync(out("export-check.json"), JSON.stringify({ summary, results, variants }, null, 1) + "\n");
console.log(JSON.stringify(summary, null, 1));
