import fs from "node:fs";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, TabStopType, AlignmentType } from "docx";
import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";

const inlineText = (x) => (Array.isArray(x) ? x.map((p) => (typeof p === "string" ? p : p.text)).join("") : x);

export const DOCX_IDS = ["cv-01", "cv-04", "cv-08", "cv-12", "cv-15", "cv-16", "cv-20", "cv-23", "cv-27", "cv-30"];
const corpus = JSON.parse(fs.readFileSync(new URL("./corpus/corpus.json", import.meta.url), "utf8"));
const dir = (p) => { const u = new URL(p, import.meta.url); fs.mkdirSync(u, { recursive: true }); return u; };

function docxFor(cv) {
  const d = cv.doc;
  const kids = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(d.header.name)] }),
    new Paragraph({ children: [new TextRun(d.header.contact.map((c) => (typeof c === "string" ? c : c.text)).join(""))] }),
  ];
  const blocks = (bs) => {
    for (const b of bs) {
      if (b.type === "paragraph") kids.push(new Paragraph({ children: [new TextRun(inlineText(b.inline))] }));
      else for (const it of b.items) kids.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun(inlineText(it))] }));
    }
  };
  for (const s of d.sections) {
    kids.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(s.title)] }));
    for (const c of s.children) {
      if (c.type === "entry") {
        kids.push(new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: 9000 }], children: [new TextRun({ text: c.title, bold: true }), new TextRun(`\t${c.date}`)] }));
        blocks(c.blocks);
      } else blocks([c]);
    }
  }
  return new Document({ creator: "spike-g1f", sections: [{ children: kids }] });
}

const outDocx = dir("./corpus/docx/");
for (const id of DOCX_IDS) {
  const buf = await Packer.toBuffer(docxFor(corpus.find((c) => c.id === id)));
  fs.writeFileSync(new URL(`${id}.docx`, outDocx), buf);
}

const outText = dir("./out/extracted/");
const inputs = [];
for (const cv of corpus) {
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(new URL(`./corpus/pdf/${cv.id}.pdf`, import.meta.url))));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const lines = text.flatMap((p) => p.split("\n")).map((l) => l.trim()).filter(Boolean);
  inputs.push({ id: cv.id, format: "pdf", pages: totalPages, lines });
}
for (const id of DOCX_IDS) {
  const { value } = await mammoth.extractRawText({ path: new URL(`./corpus/docx/${id}.docx`, import.meta.url).pathname });
  const lines = value.split("\n").map((l) => l.trim()).filter(Boolean);
  inputs.push({ id, format: "docx", pages: null, lines });
}
for (const x of inputs) fs.writeFileSync(new URL(`${x.id}.${x.format}.json`, outText), JSON.stringify(x, null, 1));
console.log(`extracted ${inputs.length} inputs: ${inputs.filter((x) => x.format === "pdf").length} pdf, ${inputs.filter((x) => x.format === "docx").length} docx; lines min ${Math.min(...inputs.map((x) => x.lines.length))} max ${Math.max(...inputs.map((x) => x.lines.length))}`);
