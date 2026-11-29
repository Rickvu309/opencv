import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { BANKS, SECTION_TITLES } from "./banks.mjs";
import { PERSONAS, ROLES } from "./personas.mjs";
import { bodyHtml, layoutOf, printDocument } from "../src/print-html.js";
import { serve } from "./serve.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SIZES = [10.5, 10, 11, 12];
const DENSITIES = ["normal", "compact", "roomy"];
const MARGINS = ["normal", "narrow", "wide"];

function fill(text, p) {
  const s = text.replace(/\{(a|b|c|y|g)\}/g, (_, k) => String(p.nums[k]));
  if (!s.includes("{site}")) return s;
  const [before, after] = s.split("{site}");
  return [before, { text: p.site, href: `https://${p.site}` }, after].filter((x) => x !== "");
}

function summaryText(sentences, words) {
  const w = sentences.join(" ").split(/\s+/).slice(0, words);
  return w.join(" ").replace(/[,;:.]+$/, "") + ".";
}

export function buildDoc(p, role, design, cfg) {
  const bank = BANKS[p.lang][role];
  const T = SECTION_TITLES[p.lang];
  const order = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) order.push([i, j]);
  const picked = order.slice(0, cfg.k);
  const exp = bank.exp.map((e, i) => ({
    type: "entry",
    title: `${e.role}, ${p.companies[i]}`,
    date: e.dates,
    blocks: [{ type: "list", style: "bullet", items: picked.filter(([ei]) => ei === i).map(([, j]) => fill(e.bullets[j], p)) }],
  }));
  const sections = [];
  if (cfg.summaryWords > 0)
    sections.push({ kind: "custom", title: T.sum, children: [{ type: "paragraph", inline: summaryText(bank.summary, cfg.summaryWords) }] });
  sections.push({ kind: "experience", title: T.exp, children: exp.filter((e) => e.blocks[0].items.length) });
  if (cfg.proj > 0)
    sections.push({
      kind: "projects",
      title: T.proj,
      children: bank.projects.slice(0, cfg.proj).map((e) => ({
        type: "entry",
        title: e.title,
        date: e.date,
        blocks: [{ type: "list", style: "bullet", items: e.bullets.map((b) => fill(b, p)) }],
      })),
    });
  const gpa = p.lang === "vi" ? `Điểm trung bình 3,${p.nums.g}/4,0. Học bổng khuyến khích học tập ba học kỳ liên tiếp.` : `GPA 3.${p.nums.g}/4.0. Merit scholarship for three terms in a row.`;
  sections.push({
    kind: "education",
    title: T.edu,
    children: [{ type: "entry", title: `${p.school}, ${bank.degree}`, date: "2020 – 2024", blocks: [{ type: "paragraph", inline: gpa }] }],
  });
  sections.push({ kind: "skills", title: T.skills, children: [{ type: "paragraph", inline: bank.skills }] });
  if (cfg.act > 0)
    sections.push({
      kind: "activities",
      title: T.act,
      children: [{ type: "list", style: "bullet", items: bank.activities.slice(0, cfg.act).map((a) => fill(a, p)) }],
    });
  return {
    v: 1,
    lang: p.lang,
    design,
    header: {
      name: p.name,
      contact: [
        { text: p.email, href: `mailto:${p.email}` },
        " · ",
        p.phone,
        " · ",
        p.city,
        " · ",
        { text: p.site, href: `https://${p.site}` },
      ],
    },
    sections,
  };
}

const CLASSES = (i) => {
  const lang = i < 15 ? 0 : 1;
  const idx = i % 15;
  void lang;
  return idx < 5 ? "near" : idx < 10 ? "fit" : "over";
};

const NEAR_TARGETS = (lh) => ({
  vi: [-2 * lh, -10, 0, 4, lh],
  en: [-lh, -3, 1, 10, 2 * lh],
});

function candidateDesigns(i, cls) {
  const font = i % 2 === 0 ? "inter" : "be-vietnam-pro";
  if (cls === "over") return [{ template: "classic", font, size: 12, density: "roomy", margins: i % 3 === 0 ? "wide" : "normal", page: "A4" }];
  const out = [];
  for (let n = 0; n < (cls === "near" ? 6 : 1); n++)
    out.push({
      template: "classic",
      font,
      size: SIZES[(i + n) % SIZES.length],
      density: DENSITIES[(i + 2 * n) % DENSITIES.length],
      margins: MARGINS[(i + n * 2) % MARGINS.length],
      page: "A4",
    });
  return out;
}

function configs() {
  const out = [];
  for (let k = 3; k <= 12; k++)
    for (let proj = 0; proj <= 2; proj++)
      for (let act = 0; act <= 3; act++) for (const summaryWords of [0, 12, 24, 36, 48, 60]) out.push({ k, proj, act, summaryWords });
  return out;
}

async function main() {
  const srv = await serve(path.join(root, "src"));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
  const allText = JSON.stringify(BANKS) + JSON.stringify(PERSONAS) + JSON.stringify(SECTION_TITLES);
  const chars = [...new Set(allText)].join("");
  const cfgs = configs();
  const corpus = [];

  for (let i = 0; i < PERSONAS.length; i++) {
    const p = PERSONAS[i];
    const role = ROLES[i % ROLES.length];
    const cls = CLASSES(i);
    const rank = i % 15;
    let best = null;
    for (const design of candidateDesigns(i, cls)) {
      const L = layoutOf(design);
      const seed = buildDoc(p, role, design, cfgs[0]);
      await page.setContent(printDocument(seed, { baseHref: srv.url }));
      await page.evaluate(async (c) => {
        await Promise.all(["400", "600", "700"].flatMap((w) => ['"Inter"', '"Be Vietnam Pro"'].map((f) => document.fonts.load(`${w} 14px ${f}`, c))));
        await document.fonts.ready;
      }, chars);
      const htmls = cfgs.map((c) => bodyHtml(buildDoc(p, role, design, c)));
      const heights = await page.evaluate((hs) => {
        const holder = document.body;
        return hs.map((h) => {
          holder.innerHTML = h;
          return document.getElementById("content").getBoundingClientRect().height;
        });
      }, htmls);
      let target;
      if (cls === "near") target = NEAR_TARGETS(L.lh)[p.lang][rank];
      else if (cls === "fit") target = -(4 + (rank - 5)) * L.lh;
      else target = (4 + (rank - 10) * 2) * L.lh;
      heights.forEach((h, n) => {
        const delta = h - L.limitPx;
        const err = Math.abs(delta - target);
        if (!best || err < best.err) best = { err, delta, design, cfg: cfgs[n], L };
      });
    }
    const doc = buildDoc(p, role, best.design, best.cfg);
    for (const t of JSON.stringify(doc).match(/"[^"]*[̀-ͯ][^"]*"/g) ?? []) throw new Error(`NFD text in ${p.name}: ${t}`);
    corpus.push({
      id: `cv-${String(i + 1).padStart(2, "0")}`,
      class: cls,
      role,
      tuned: { chromiumOffsetPx: Number(best.delta.toFixed(2)), lh: best.L.lh, limitPx: best.L.limitPx },
      doc,
    });
    console.log(corpus.at(-1).id, p.lang, cls, role, best.design.font, best.design.size, best.design.density, best.design.margins, `offset=${best.delta.toFixed(1)}px (${(best.delta / best.L.lh).toFixed(2)} lines)`);
  }
  fs.writeFileSync(path.join(root, "corpus/corpus.json"), JSON.stringify(corpus, null, 1) + "\n");
  await browser.close();
  srv.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
