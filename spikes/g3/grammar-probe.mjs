import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { buildCatalog } from "./tools.mjs";
import { MODELS, costUsd, record, guard } from "./pricing.mjs";

const client = new Anthropic();
const LEDGER = new URL("./out/ledger.jsonl", import.meta.url);
const base = buildCatalog().map((c) => c.def);
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const models = (args.models ?? "haiku").split(",").map((m) => MODELS[m]);

const dropFormats = (s) => JSON.parse(JSON.stringify(s, (k, v) => (k === "format" ? undefined : v)));
const variants = {
  all_strict: base,
  all_strict_no_formats: base.map((t) => ({ ...t, input_schema: dropFormats(t.input_schema) })),
  writes_strict_reads_loose: base.map((t) => (["read_paper", "read_board", "read_job", "read_attachment", "capture_job_post", "check_fit", "ask_question"].includes(t.name) ? { ...t, strict: false } : t)),
};
for (let n = 1; n <= base.length; n++) variants[`first_${n}_strict`] = base.map((t, i) => (i < n ? t : { ...t, strict: false }));

async function tryTools(model, tools) {
  guard();
  try {
    const res = await client.messages.create({ model, max_tokens: 256, output_config: { effort: "low" }, tools, tool_choice: { type: "auto" }, messages: [{ role: "user", content: "Reply with the single word ok. Do not call any tool." }] });
    record(LEDGER, { gate: "g3", kind: "grammar_probe", model, usage: res.usage, costUsd: costUsd(model, res.usage), at: new Date().toISOString() });
    return { ok: true };
  } catch (e) {
    return { ok: false, status: e.status ?? null, error: String(e.message).slice(0, 300) };
  }
}

const out = {};
for (const model of models) {
  out[model] = {};
  for (const name of ["all_strict", "all_strict_no_formats", "writes_strict_reads_loose"]) {
    out[model][name] = await tryTools(model, variants[name]);
    console.log(model, name, out[model][name].ok ? "accepted" : `rejected ${out[model][name].status}`);
  }
  let lo = 1, hi = base.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const r = await tryTools(model, variants[`first_${mid}_strict`]);
    out[model][`first_${mid}_strict`] = r;
    console.log(model, `first_${mid}_strict`, r.ok ? "accepted" : "rejected");
    if (r.ok) lo = mid; else hi = mid - 1;
  }
  out[model].maxStrictPrefix = lo;
  out[model].maxStrictPrefixTools = base.slice(0, lo).map((t) => t.name);
  console.log(model, "largest accepted strict prefix:", lo);
}
const file = new URL("./out/grammar-probe.json", import.meta.url);
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
fs.writeFileSync(file, JSON.stringify({ ...prev, ...out }, null, 1));
