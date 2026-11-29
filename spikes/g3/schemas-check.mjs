import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { buildCatalog } from "./tools.mjs";
import { MODELS, costUsd, record, guard } from "./pricing.mjs";

const client = new Anthropic();
const LEDGER = new URL("./out/ledger.jsonl", import.meta.url);
const catalog = buildCatalog();
const results = [];
for (const { def } of catalog) {
  guard();
  try {
    const res = await client.messages.create({ model: MODELS.haiku, max_tokens: 512, output_config: { effort: "low" }, tools: [def], tool_choice: { type: "auto" }, messages: [{ role: "user", content: "Reply with the single word ok. Do not call any tool." }] });
    const cost = costUsd(MODELS.haiku, res.usage);
    record(LEDGER, { gate: "g3", kind: "schema_check", model: MODELS.haiku, tool: def.name, stop_reason: res.stop_reason, usage: res.usage, costUsd: cost, at: new Date().toISOString() });
    results.push({ tool: def.name, accepted: true, status: 200, stop_reason: res.stop_reason, request_id: res._request_id ?? null });
  } catch (e) {
    results.push({ tool: def.name, accepted: false, status: e.status ?? null, error: String(e.message).slice(0, 500) });
  }
  const r = results.at(-1);
  console.log(r.tool, r.accepted ? "accepted" : `REJECTED ${r.status} ${r.error}`);
}
fs.mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("./out/schemas-check.json", import.meta.url), JSON.stringify({ model: MODELS.haiku, tools: catalog.map((c) => c.def), results }, null, 1));
console.log(`${results.filter((r) => r.accepted).length}/${results.length} schemas accepted with strict: true`);
