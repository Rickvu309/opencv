import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { MODELS, costUsd, record, guard } from "../g3/pricing.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const key = args.model ?? "haiku";
const model = MODELS[key];
const effort = args.effort ?? "low";
const concurrency = Number(args.concurrency ?? 4);
const LEDGER = new URL("./out/ledger.jsonl", import.meta.url);
const inDir = new URL("./out/extracted/", import.meta.url);
const outDir = new URL(`./out/import/${key}/`, import.meta.url);
fs.mkdirSync(outDir, { recursive: true });
const client = new Anthropic();

const TextRef = { type: "object", additionalProperties: false, required: ["text", "lines"], properties: { text: { type: "string" }, lines: { type: "array", items: { type: "integer" } } } };
const Block = { type: "object", additionalProperties: false, required: ["type", "text", "lines"], properties: { type: { type: "string", enum: ["paragraph", "bullet"] }, text: { type: "string" }, lines: { type: "array", items: { type: "integer" } } } };
const Entry = { type: "object", additionalProperties: false, required: ["type", "title", "date", "blocks"], properties: { type: { type: "string", const: "entry" }, title: TextRef, date: { anyOf: [TextRef, { type: "null" }] }, blocks: { type: "array", items: Block } } };
export const IMPORT_SCHEMA = {
  type: "object", additionalProperties: false, required: ["header", "sections", "unplaced"],
  properties: {
    header: { type: "object", additionalProperties: false, required: ["name", "contact"], properties: { name: TextRef, contact: { type: "array", items: TextRef } } },
    sections: { type: "array", items: { type: "object", additionalProperties: false, required: ["kind", "title", "children"], properties: { kind: { type: "string", enum: ["experience", "education", "skills", "projects", "activities", "custom"] }, title: TextRef, children: { type: "array", items: { anyOf: [Entry, Block] } } } } },
    unplaced: { type: "array", items: { type: "object", additionalProperties: false, required: ["line", "text", "reason"], properties: { line: { type: "integer" }, text: { type: "string" }, reason: { type: "string" } } } },
  },
};

const SYSTEM = `You turn the text layer of an uploaded CV into opencv's CV structure. The text was extracted from a PDF or Word file, so one sentence can wrap across several numbered lines, and an entry's title and date can share one line.

Rules:
- Copy text exactly as it appears. Do not fix spelling, translate, reword, add or summarise. Join a sentence that wraps across lines with a single space. Leave out bullet characters such as "•".
- Split each contact detail (email, phone, address, link) into its own contact item. Leave out separators such as "·".
- When an entry line holds a title and a date, put the date in date and the rest in title.
- Every line number must appear in exactly one place: in the lines of the field that holds its text, or in unplaced with a short reason. A line split across two fields (such as a title and a date) is listed in both.
- Section kind is one of experience, education, skills, projects, activities or custom. Use custom for a summary or anything else.
- Never invent a field. A section with no entries has its text as paragraph or bullet children.`;

async function importOne(file) {
  const x = JSON.parse(fs.readFileSync(new URL(file, inDir), "utf8"));
  const numbered = x.lines.map((l, i) => `L${i + 1}: ${l}`).join("\n");
  guard();
  const t0 = Date.now();
  const res = await client.messages.create({
    model, max_tokens: 16000, system: SYSTEM,
    output_config: { effort, format: { type: "json_schema", schema: IMPORT_SCHEMA } },
    messages: [{ role: "user", content: `<cv_text format="${x.format}" lines="${x.lines.length}">\n${numbered}\n</cv_text>` }],
  });
  const row = { gate: "g1f", model, input: file, effort, stop_reason: res.stop_reason, usage: res.usage, costUsd: costUsd(model, res.usage), ms: Date.now() - t0, at: new Date().toISOString() };
  record(LEDGER, row);
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  fs.writeFileSync(new URL(file, outDir), JSON.stringify({ id: x.id, format: x.format, stop_reason: res.stop_reason, usage: res.usage, costUsd: row.costUsd, ms: row.ms, output: parsed, raw: parsed ? undefined : text }, null, 1));
  console.log(`${model} ${file} stop=${res.stop_reason} $${row.costUsd.toFixed(4)} ${row.ms}ms`);
}

const files = fs.readdirSync(inDir).filter((f) => f.endsWith(".json")).sort().filter((f) => !args.only || args.only.split(",").some((o) => f.startsWith(o)));
let halted = false;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (files.length && !halted) {
    const f = files.shift();
    try { await importOne(f); }
    catch (e) { console.log(`${model} ${f} ERROR ${e.status ?? ""} ${String(e.message).slice(0, 300)}`); if (String(e.message).startsWith("spend guard")) halted = true; }
  }
}));
