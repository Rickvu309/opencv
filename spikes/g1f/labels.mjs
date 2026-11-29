import fs from "node:fs";

const corpus = JSON.parse(fs.readFileSync(new URL("./corpus/corpus.json", import.meta.url), "utf8"));
const contactItems = (contact) => contact.map((c) => (typeof c === "string" ? c : c.text)).filter((t) => t.trim() !== "·" && t.trim() !== "");

export const inlineText = (x) => (Array.isArray(x) ? x.map((p) => (typeof p === "string" ? p : p.text)).join("") : x);

function blocksOf(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.type === "paragraph") out.push({ type: "paragraph", text: inlineText(b.inline) });
    else if (b.type === "list") for (const it of b.items) out.push({ type: "bullet", text: inlineText(it) });
  }
  return out;
}

fs.mkdirSync(new URL("./labels/", import.meta.url), { recursive: true });
for (const cv of corpus) {
  const d = cv.doc;
  const sections = d.sections.map((s) => {
    const entries = [], blocks = [];
    for (const c of s.children) {
      if (c.type === "entry") entries.push({ title: c.title, date: c.date, blocks: blocksOf(c.blocks) });
      else blocks.push(...blocksOf([c]));
    }
    return { kind: s.kind, title: s.title, entries, blocks };
  });
  const label = { id: cv.id, lang: d.lang, name: d.header.name, contact: contactItems(d.header.contact), sections };
  fs.writeFileSync(new URL(`./labels/${cv.id}.json`, import.meta.url), JSON.stringify(label, null, 1));
}
fs.writeFileSync(new URL("./labels/WRITTEN_AT.txt", import.meta.url), `labels written from corpus/corpus.json source data at ${new Date().toISOString()}, before any model call\n`);
console.log(`wrote ${corpus.length} label files`);
