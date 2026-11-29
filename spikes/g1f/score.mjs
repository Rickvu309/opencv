import fs from "node:fs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const key = args.model ?? "haiku";
const dir = new URL(`./out/import/${key}/`, import.meta.url);
const N = (s) => (s ?? "").normalize("NFC").replace(/•/g, " ").replace(/\s+/g, " ").trim();
const low = (s) => N(s).toLowerCase();
const tokens = (s) => low(s).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

function multisetMatch(labels, outs, eq = (a, b) => a === b) {
  const pool = [...outs];
  let hit = 0;
  const missed = [];
  for (const l of labels) {
    const i = pool.findIndex((o) => eq(l, o));
    if (i >= 0) { hit++; pool.splice(i, 1); } else missed.push(l);
  }
  return { hit, labels: labels.length, outs: outs.length, missed, extra: pool };
}

function flatten(o) {
  const texts = [];
  const blocks = [];
  const entries = [];
  texts.push({ field: "name", ...o.header.name });
  for (const c of o.header.contact) texts.push({ field: "contact", ...c });
  for (const s of o.sections) {
    texts.push({ field: "sectionTitle", ...s.title });
    for (const c of s.children) {
      if (c.type === "entry") {
        texts.push({ field: "entryTitle", ...c.title });
        if (c.date) texts.push({ field: "entryDate", ...c.date });
        entries.push({ title: c.title.text, date: c.date?.text ?? null, section: s.title.text });
        for (const b of c.blocks) { texts.push({ field: b.type, ...b }); blocks.push({ ...b, entry: c.title.text, section: s.title.text }); }
      } else { texts.push({ field: c.type, ...c }); blocks.push({ ...c, entry: null, section: s.title.text }); }
    }
  }
  return { texts, blocks, entries };
}

function labelFlat(l) {
  const blocks = [], entries = [];
  for (const s of l.sections) {
    for (const b of s.blocks) blocks.push({ ...b, entry: null, section: s.title });
    for (const e of s.entries) { entries.push({ title: e.title, date: e.date, section: s.title }); for (const b of e.blocks) blocks.push({ ...b, entry: e.title, section: s.title }); }
  }
  return { blocks, entries };
}

const rows = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const r = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"));
  const src = JSON.parse(fs.readFileSync(new URL(`./out/extracted/${f}`, import.meta.url), "utf8"));
  const label = JSON.parse(fs.readFileSync(new URL(`./labels/${r.id}.json`, import.meta.url), "utf8"));
  if (!r.output) { rows.push({ file: f, id: r.id, format: r.format, failed: true, stop: r.stop_reason }); continue; }
  const o = r.output;
  const { texts, blocks, entries } = flatten(o);
  const n = src.lines.length;
  const cited = new Set([...texts.flatMap((t) => t.lines), ...o.unplaced.map((u) => u.line)]);
  const missing = Array.from({ length: n }, (_, i) => i + 1).filter((i) => !cited.has(i));
  const invalidRefs = [...cited].filter((i) => i < 1 || i > n);
  const srcTok = new Set(tokens(src.lines.join("\n")));
  const invented = [];
  for (const t of [...texts, ...o.unplaced]) for (const tok of tokens(t.text)) if (!srcTok.has(tok)) invented.push({ field: t.field ?? "unplaced", token: tok, text: t.text });
  const verbatim = texts.filter((t) => {
    const joined = low(t.lines.filter((i) => i >= 1 && i <= n).map((i) => src.lines[i - 1]).join(" "));
    return joined.includes(low(t.text));
  }).length;
  const lf = labelFlat(label);
  const contact = multisetMatch(label.contact.map(N), o.header.contact.map((c) => N(c.text)));
  const titles = multisetMatch(label.sections.map((s) => low(s.title)), o.sections.map((s) => low(s.title.text)));
  const kindPairs = label.sections.map((s) => [s, o.sections.find((x) => low(x.title.text) === low(s.title))]).filter(([, x]) => x);
  const entryTitles = multisetMatch(lf.entries.map((e) => N(e.title)), entries.map((e) => N(e.title)));
  const datePairs = lf.entries.map((e) => [e, entries.find((x) => N(x.title) === N(e.title))]).filter(([, x]) => x);
  const blockText = multisetMatch(lf.blocks.map((b) => N(b.text)), blocks.map((b) => N(b.text)));
  const blockPairs = lf.blocks.map((b) => [b, blocks.find((x) => N(x.text) === N(b.text))]).filter(([, x]) => x);
  rows.push({
    file: f, id: r.id, format: r.format, lang: label.lang, lines: n, stop: r.stop_reason, costUsd: r.costUsd, ms: r.ms,
    missingLines: missing, invalidRefs, unplaced: o.unplaced, inventedTokens: invented,
    verbatim: { hit: verbatim, of: texts.length },
    acc: {
      name: N(o.header.name.text) === N(label.name) ? 1 : 0,
      contact, sectionTitle: titles,
      sectionKind: { hit: kindPairs.filter(([s, x]) => s.kind === x.kind).length, of: kindPairs.length, wrong: kindPairs.filter(([s, x]) => s.kind !== x.kind).map(([s, x]) => `${s.title}: ${s.kind}->${x.kind}`) },
      entryTitle: entryTitles,
      entryDate: { hit: datePairs.filter(([e, x]) => N(e.date) === N(x.date)).length, of: datePairs.length },
      blockText,
      blockType: { hit: blockPairs.filter(([b, x]) => b.type === x.type).length, of: blockPairs.length },
      blockPlacement: { hit: blockPairs.filter(([b, x]) => N(b.entry) === N(x.entry) && low(b.section) === low(x.section)).length, of: blockPairs.length },
    },
  });
}

const by = (fmt) => rows.filter((r) => !r.failed && (!fmt || r.format === fmt));
const sum = (rs, get) => rs.reduce((a, r) => a + get(r), 0);
function agg(rs) {
  const rate = (h, o) => (o ? +(h / o).toFixed(4) : null);
  return {
    files: rs.length,
    filesAllLinesPlaced: rs.filter((r) => r.missingLines.length === 0 && r.invalidRefs.length === 0).length,
    missingLines: sum(rs, (r) => r.missingLines.length), totalLines: sum(rs, (r) => r.lines),
    unplacedLines: sum(rs, (r) => r.unplaced.length),
    inventedTokens: sum(rs, (r) => r.inventedTokens.length),
    verbatimRate: rate(sum(rs, (r) => r.verbatim.hit), sum(rs, (r) => r.verbatim.of)),
    name: rate(sum(rs, (r) => r.acc.name), rs.length),
    contactRecall: rate(sum(rs, (r) => r.acc.contact.hit), sum(rs, (r) => r.acc.contact.labels)),
    contactPrecision: rate(sum(rs, (r) => r.acc.contact.hit), sum(rs, (r) => r.acc.contact.outs)),
    sectionTitleRecall: rate(sum(rs, (r) => r.acc.sectionTitle.hit), sum(rs, (r) => r.acc.sectionTitle.labels)),
    sectionKind: rate(sum(rs, (r) => r.acc.sectionKind.hit), sum(rs, (r) => r.acc.sectionKind.of)),
    entryTitleRecall: rate(sum(rs, (r) => r.acc.entryTitle.hit), sum(rs, (r) => r.acc.entryTitle.labels)),
    entryTitlePrecision: rate(sum(rs, (r) => r.acc.entryTitle.hit), sum(rs, (r) => r.acc.entryTitle.outs)),
    entryDate: rate(sum(rs, (r) => r.acc.entryDate.hit), sum(rs, (r) => r.acc.entryDate.of)),
    blockTextRecall: rate(sum(rs, (r) => r.acc.blockText.hit), sum(rs, (r) => r.acc.blockText.labels)),
    blockTextPrecision: rate(sum(rs, (r) => r.acc.blockText.hit), sum(rs, (r) => r.acc.blockText.outs)),
    blockType: rate(sum(rs, (r) => r.acc.blockType.hit), sum(rs, (r) => r.acc.blockType.of)),
    blockPlacement: rate(sum(rs, (r) => r.acc.blockPlacement.hit), sum(rs, (r) => r.acc.blockPlacement.of)),
    costUsd: +sum(rs, (r) => r.costUsd).toFixed(4), meanMs: Math.round(sum(rs, (r) => r.ms) / Math.max(1, rs.length)),
  };
}
const summary = { model: key, failed: rows.filter((r) => r.failed).map((r) => r.file), all: agg(by()), pdf: agg(by("pdf")), docx: agg(by("docx")) };
fs.writeFileSync(new URL(`./out/scores-${key}.json`, import.meta.url), JSON.stringify({ summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const r of rows.filter((x) => x.failed || x.missingLines.length || x.inventedTokens.length || x.invalidRefs.length)) console.log(r.file, r.failed ? `FAILED ${r.stop}` : `missing=${JSON.stringify(r.missingLines)} invalid=${JSON.stringify(r.invalidRefs)} invented=${JSON.stringify(r.inventedTokens.map((t) => t.token))}`);
