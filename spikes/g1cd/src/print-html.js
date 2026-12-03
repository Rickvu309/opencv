export const A4_PX = { w: 794, h: 1122 };

const FONT_STACK = {
  "inter": '"Inter", sans-serif',
  "be-vietnam-pro": '"Be Vietnam Pro", sans-serif',
};
const SIZE_PX = { 10: 13, 10.5: 14, 11: 15, 12: 16 };
const LINE_RATIO = {
  "inter": { roomy: 1.65, normal: 1.5, compact: 1.4 },
  "be-vietnam-pro": { roomy: 1.8, normal: 1.65, compact: 1.55 },
};
const MARGIN_PX = { wide: { x: 96, y: 80 }, normal: { x: 88, y: 72 }, narrow: { x: 72, y: 56 } };

export function layoutOf(design) {
  const fs = SIZE_PX[design.size];
  const lh = Math.round(fs * LINE_RATIO[design.font][design.density]);
  const m = MARGIN_PX[design.margins];
  return {
    fs,
    lh,
    padX: m.x,
    padY: m.y,
    contentW: A4_PX.w - 2 * m.x,
    limitPx: A4_PX.h - 2 * m.y,
    gap: Math.round(lh / 2),
  };
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

let NOBREAK = false;
let FILLER = false;
let DATE_FIRST = false;
let DATE_TAB = false;
let EN_FILL = false;

const words = (s) => (NOBREAK ? esc(s).replace(/\S*-\S*/g, (w) => `<span class="nb">${w}</span>`) : esc(s));

function inline(x) {
  if (typeof x === "string") return words(x);
  return x
    .map((r) => (typeof r === "string" ? words(r) : `<a href="${esc(r.href)}"${NOBREAK ? ' class="nb"' : ""}>${esc(r.text)}</a>`))
    .join("");
}

function block(b) {
  if (b.type === "paragraph") return `<p>${inline(b.inline)}</p>`;
  const items = b.items.map((t) => `<li><span class="mark">•</span><span class="txt">${inline(t)}</span></li>`);
  return `<ul>${items.join("")}</ul>`;
}

function entry(e) {
  const date = `<span class="date">${esc(e.date)}</span>`;
  if (DATE_TAB) return `<div class="entry"><div class="head"><h3>${inline(e.title)}\t${date}</h3></div>${e.blocks.map(block).join("")}</div>`;
  const fill = FILLER ? `<span class="fill">${"\u00a0".repeat(160)}</span>` : EN_FILL ? `<span class="fill"></span>` : "";
  const head = DATE_FIRST ? `${date}<h3>${inline(e.title)}</h3>` : `<h3>${inline(e.title)}</h3>${fill}${date}`;
  return `<div class="entry"><div class="head">${head}</div>${e.blocks.map(block).join("")}</div>`;
}

export function bodyHtml(doc) {
  const head = `<header><h1>${esc(doc.header.name)}</h1><p class="contact">${inline(doc.header.contact)}</p></header>`;
  const sections = doc.sections.map(
    (s) =>
      `<section><h2>${esc(s.title)}</h2>${s.children.map((c) => (c.type === "entry" ? entry(c) : block(c))).join("")}</section>`,
  );
  return `<div class="sheet" id="sheet"><div class="content" id="content">${head}${sections.join("")}</div></div>`;
}

export const VARIANT_CSS = {
  "date-inline": ".head{display:block}.head h3{display:inline}.date{display:inline;margin-left:8px}",
  "date-filler": ".head h3{flex:0 1 auto}.fill{flex:1 1 0;min-width:16px;overflow:hidden;white-space:pre}.date{margin-left:0}",
  // Raise the entry head so its baseline sits more than 1.5 font sizes above the next line.
  // pdftotext then keeps the title and the text below it in separate blocks. Paint only, no layout change.
  "head-lift": ".head{position:relative;top:min(0px,calc(var(--lh) - 1.5 * var(--fs) - 1px))}",
  "date-justify": ".head{display:block;text-align:justify;text-align-last:justify}.head h3{display:inline}.date{display:inline;margin-left:16px}",
  "date-float": ".head{display:block}.date{float:right}.head h3{display:block}",
  // One text run: title, a tab, then the date. tab-size is set per entry after layout (fillDateGaps in measure.js) so the tab stop lands where the date ends at the content edge.
  "date-tab": ".head{display:block}.head h3{white-space:pre-wrap}.head .date{font-weight:400;margin-left:0}",
  // The design's flex row, with the gap before the date filled by en spaces (U+2002) after layout.
  // Readers drop U+0020 glyphs but keep U+2002, so the title and date stay one run of nearby glyphs.
  "date-enfill": ".head h3{flex:0 1 auto}.fill{flex:1 1 0;min-width:16px;overflow:hidden;white-space:pre}.date{margin-left:0}",
  "date-table": ".head{display:table;width:100%}.head h3{display:table-cell}.date{display:table-cell;width:1%;text-align:right;padding-left:16px;margin-left:0}",
};

export function printDocument(doc, opts = {}) {
  const L = layoutOf(doc.design);
  NOBREAK = Boolean(opts.nobreak);
  FILLER = (opts.css ?? []).includes("date-filler");
  DATE_FIRST = (opts.css ?? []).includes("date-float");
  DATE_TAB = (opts.css ?? []).includes("date-tab");
  EN_FILL = (opts.css ?? []).includes("date-enfill");
  const extra = (opts.css ?? []).map((k) => VARIANT_CSS[k]).join("");
  const base = opts.baseHref ? `<base href="${esc(opts.baseHref)}">` : "";
  const vars =
    `:root{--ff:${FONT_STACK[doc.design.font]};--fs:${L.fs}px;--lh:${L.lh}px;--gap:${L.gap}px;` +
    `--pad-x:${L.padX}px;--pad-y:${L.padY}px;--content-w:${L.contentW}px;--content-limit:${L.limitPx}px}` +
    `@page{size:A4;margin:${L.padY}px ${L.padX}px}`;
  return (
    `<!doctype html><html lang="${doc.lang}"><head><meta charset="utf-8">${base}` +
    `<meta name="viewport" content="width=794">` +
    `<link rel="stylesheet" href="fonts.css"><link rel="stylesheet" href="template.css">` +
    `<style>${vars}${extra}</style></head><body>${bodyHtml(doc)}</body></html>`
  );
}

export function expectedWords(doc) {
  const text = (x) => (typeof x === "string" ? x : x.map((r) => (typeof r === "string" ? r : r.text)).join(""));
  const out = [doc.header.name, text(doc.header.contact)];
  for (const s of doc.sections) {
    out.push(s.title.toLocaleUpperCase(doc.lang));
    for (const c of s.children) {
      if (c.type === "entry") {
        out.push(text(c.title), c.date);
        for (const b of c.blocks) pushBlock(out, b, text);
      } else pushBlock(out, c, text);
    }
  }
  return out.join(" ").normalize("NFC").split(/\s+/).filter(Boolean);
}

function pushBlock(out, b, text) {
  if (b.type === "paragraph") out.push(text(b.inline));
  else for (const i of b.items) out.push("•", text(i));
}
