import { AlignmentType, Document, ExternalHyperlink, HeadingLevel, LevelFormat, Packer, Paragraph, TabStopType, TextRun } from "docx";
import { layoutOf } from "./print-html.js";

const FONT = { "inter": "Inter", "be-vietnam-pro": "Be Vietnam Pro" };
const TWIP_PER_PX = 15;

function runs(x, opts = {}) {
  if (typeof x === "string") return [new TextRun({ text: x, ...opts })];
  return x.map((r) =>
    typeof r === "string"
      ? new TextRun({ text: r, ...opts })
      : new ExternalHyperlink({ link: r.href, children: [new TextRun({ text: r.text, style: "Hyperlink", ...opts })] }),
  );
}

export function docxOf(doc) {
  const L = layoutOf(doc.design);
  const font = FONT[doc.design.font];
  const half = Math.round(doc.design.size * 2);
  const contentTw = L.contentW * TWIP_PER_PX;
  const line = Math.round(L.lh * TWIP_PER_PX);
  const after = Math.round(L.gap * TWIP_PER_PX);
  const children = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(doc.header.name) }),
    new Paragraph({ spacing: { after }, children: runs(doc.header.contact) }),
  ];
  const block = (b, last) => {
    if (b.type === "paragraph") return [new Paragraph({ spacing: { after: last ? after : 0 }, children: runs(b.inline) })];
    return b.items.map(
      (t, i) => new Paragraph({ numbering: { reference: "cv-bullets", level: 0 }, spacing: { after: last && i === b.items.length - 1 ? after : 0 }, children: runs(t) }),
    );
  };
  for (const s of doc.sections) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(s.title.toLocaleUpperCase(doc.lang)) }));
    for (const c of s.children) {
      if (c.type === "entry") {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            tabStops: [{ type: TabStopType.RIGHT, position: contentTw }],
            children: [...runs(c.title), new TextRun({ text: `\t${c.date}`, bold: false, color: "52525B" })],
          }),
        );
        c.blocks.forEach((b, i) => children.push(...block(b, i === c.blocks.length - 1)));
      } else children.push(...block(c, true));
    }
  }
  const base = { font, size: half, color: "1B1B1F" };
  const heading = (id, name, size, level, extra = {}) => ({
    id,
    name,
    basedOn: "Normal",
    next: "Normal",
    quickFormat: true,
    run: { ...base, size, bold: true },
    paragraph: { outlineLevel: level, spacing: { before: 0, after: 0, line: extra.line ?? line, lineRule: "exact" }, ...extra.paragraph },
  });
  const d = new Document({
    creator: "opencv spike g1cd",
    title: doc.header.name,
    styles: {
      default: { document: { run: base, paragraph: { spacing: { line, lineRule: "exact" } } } },
      paragraphStyles: [
        heading("Heading1", "heading 1", half * 2, 0, { line: line * 2 }),
        heading("Heading2", "heading 2", half, 1, {
          paragraph: { outlineLevel: 1, spacing: { before: line, after, line, lineRule: "exact" }, border: { bottom: { style: "single", size: 6, color: "D4D4D8", space: 2 } } },
        }),
        heading("Heading3", "heading 3", half, 2),
      ],
    },
    numbering: {
      config: [
        {
          reference: "cv-bullets",
          levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 16 * TWIP_PER_PX, hanging: 16 * TWIP_PER_PX } } } }],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: L.padY * TWIP_PER_PX, bottom: L.padY * TWIP_PER_PX, left: L.padX * TWIP_PER_PX, right: L.padX * TWIP_PER_PX },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(d);
}

export function docxExpect(doc) {
  let bullets = 0;
  let entries = 0;
  const links = [];
  const collect = (x) => typeof x !== "string" && x.forEach((r) => typeof r !== "string" && links.push(r.href));
  collect(doc.header.contact);
  for (const s of doc.sections)
    for (const c of s.children) {
      const blocks = c.type === "entry" ? (entries++, collect(c.title), c.blocks) : [c];
      for (const b of blocks) {
        if (b.type === "paragraph") collect(b.inline);
        else b.items.forEach((t) => (bullets++, collect(t)));
      }
    }
  return { sections: doc.sections.length, entries, bullets, links };
}
