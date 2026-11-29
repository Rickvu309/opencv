import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { CASES } from "./fixtures.mjs";
import { buildCatalog, Runtime } from "./tools.mjs";
import { SYSTEM } from "./system.mjs";
import { MODELS, costUsd, record, guard } from "./pricing.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const key = args.model ?? "haiku";
const model = MODELS[key];
const only = args.cases ? new Set(args.cases.split(",")) : null;
const concurrency = Number(args.concurrency ?? 4);
const MAX_CALLS = 10;
const LEDGER = new URL("./out/ledger.jsonl", import.meta.url);
const outDir = new URL(`./out/runs/${key}/`, import.meta.url);
fs.mkdirSync(outDir, { recursive: true });

const client = new Anthropic();
const catalog = buildCatalog();
const tools = catalog.map((c) => (c.spec.kind === "read" ? { ...c.def, strict: false } : c.def));
const specByName = Object.fromEntries(catalog.map((c) => [c.def.name, c.spec]));

async function runCase(c) {
  const rt = new Runtime(c);
  const messages = [{ role: "user", content: c.msg }];
  const calls = [];
  let stop = null;
  const t0 = Date.now();
  for (let i = 0; i < MAX_CALLS; i++) {
    guard();
    const res = await client.messages.create({
      model, max_tokens: 8000, system: SYSTEM, tools, tool_choice: { type: "auto" }, messages,
      output_config: { effort: "medium" }, cache_control: { type: "ephemeral" },
    });
    const row = { gate: "g3", model, case: c.id, call: i + 1, stop_reason: res.stop_reason, usage: res.usage, costUsd: costUsd(model, res.usage), at: new Date().toISOString() };
    record(LEDGER, row);
    calls.push(row);
    messages.push({ role: "assistant", content: res.content });
    stop = res.stop_reason;
    if (res.stop_reason !== "tool_use") break;
    const results = [];
    for (const b of res.content) {
      if (b.type !== "tool_use") continue;
      const spec = specByName[b.name];
      const parsed = spec?.input.safeParse(b.input);
      let content;
      let isError = false;
      if (!spec) { content = `unknown tool ${b.name}`; isError = true; }
      else if (!parsed.success) { content = JSON.stringify({ code: "schema", issues: parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`) }); isError = true; }
      else {
        try { content = rt.exec(b.name, parsed.data); }
        catch (e) { content = JSON.stringify({ code: e.code ?? "error", message: e.message }); isError = true; }
      }
      rt.log.push({ call: i + 1, tool: b.name, input: b.input, is_error: isError, result: content.slice(0, 4000) });
      results.push({ type: "tool_result", tool_use_id: b.id, content, ...(isError ? { is_error: true } : {}) });
    }
    messages.push({ role: "user", content: results });
    if (rt.end) { stop = `awaiting_${rt.end.by}`; break; }
    if (i === MAX_CALLS - 1) stop = "call_cap";
  }
  const reply = messages.filter((m) => m.role === "assistant").flatMap((m) => m.content).filter((b) => b.type === "text").map((b) => b.text).join("\n\n");
  const out = {
    case: c.id, model, stop, workedMs: Date.now() - t0, calls, costUsd: calls.reduce((a, r) => a + r.costUsd, 0),
    toolLog: rt.log, writes: rt.writes, proposals: rt.proposals, end: rt.end, changes: [...rt.changes.values()],
    fits: Object.fromEntries(Object.entries(rt.papers).map(([id, p]) => [id, rt.fit(p)])), reply, finalBoard: rt.board,
  };
  fs.writeFileSync(new URL(`${c.id}.json`, outDir), JSON.stringify(out, null, 1));
  console.log(`${model} ${c.id} stop=${stop} calls=${calls.length} cost=$${out.costUsd.toFixed(4)} writes=${rt.writes.length}`);
  return out;
}

const pending = CASES.filter((c) => !only || only.has(c.id));
let halted = false;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (pending.length && !halted) {
    const c = pending.shift();
    try { await runCase(c); }
    catch (e) {
      console.log(`${model} ${c.id} ERROR ${e.status ?? ""} ${e.message}`);
      if (String(e.message).startsWith("spend guard")) halted = true;
    }
  }
}));
console.log(`spent so far: $${guard().toFixed(4)}`);
