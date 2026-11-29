import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const set = JSON.parse(fs.readFileSync(path.join(root, "data/set.json"), "utf8"));
const outDir = path.join(root, process.env.G4_OUT ?? "out/extract");
fs.mkdirSync(outDir, { recursive: true });
const MODEL = "claude-haiku-5-5";
const only = process.argv.slice(2);

const field = { type: "object", additionalProperties: false, required: ["value", "evidence"], properties: {
  value: { type: ["string", "null"] }, evidence: { type: ["string", "null"], description: "exact substring copied from the post text that states the value, or null" } } };
const SCHEMA = { type: "object", additionalProperties: false, required: ["role", "company", "deadline"], properties: {
  role: field, company: field,
  deadline: { ...field, properties: { ...field.properties, value: { type: ["string", "null"], description: "YYYY-MM-DD or null" } } } } };

const SYSTEM = [
  "You read one job post and return the role, the hiring company and the application deadline.",
  "Every value must come from the post text, and its evidence must be an exact substring of the post text, copied character for character.",
  "role: the job title being hired for, without salary, location or urgency tags.",
  "company: the employer named in the post. If the post names no employer, return null. Do not use the job board or the Facebook group as the company unless the post says it is the employer.",
  "deadline: the last day to apply, only when a calendar date for it is written in the post. Relative text such as 'expires in 20 days' is not a date: return null. Dates of other jobs, posting dates and update dates are not the deadline. Vietnamese dates are DD/MM/YYYY.",
].join("\n");

function run(post, text) {
  const t0 = performance.now();
  const r = spawnSync("claude", ["-p", "--model", MODEL, "--output-format", "json", "--json-schema", JSON.stringify(SCHEMA), "--system-prompt", SYSTEM,
    "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"],
    { input: `Job post text:\n<<<\n${text}\n>>>`, encoding: "utf8", maxBuffer: 32e6, timeout: 180000 });
  const ms = Math.round(performance.now() - t0);
  let env = null; try { env = JSON.parse(r.stdout); } catch {}
  return { ms, exit: r.status, env, stderr: (r.stderr ?? "").slice(0, 500) };
}

const literal = (ev, text) => !!ev && text.includes(ev);
function guard(out, text) {
  const g = structuredClone(out);
  for (const k of ["role", "company", "deadline"]) if (g[k]?.value && !literal(g[k].evidence, text)) g[k] = { value: null, evidence: null, dropped: "evidence not in source" };
  if (g.deadline?.value) {
    const m = g.deadline.value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const ev = g.deadline.evidence ?? "";
    const dmY = m && new RegExp(`(?<!\\d)0?${+m[3]}\\s*[/.-]\\s*0?${+m[2]}\\s*[/.-]\\s*${m[1]}(?!\\d)`).test(ev);
    if (!dmY) g.deadline = { value: null, evidence: null, dropped: "date not literally in evidence" };
  }
  return g;
}

if (process.env.REGUARD) { for (const p of set) { const f = path.join(outDir, `${p.id}.json`); const rec = JSON.parse(fs.readFileSync(f, "utf8")); const text = fs.readFileSync(path.join(root, "data/posts", `${p.id}.txt`), "utf8"); rec.guarded = rec.raw ? guard(rec.raw, text) : null; fs.writeFileSync(f, JSON.stringify(rec, null, 1)); } process.exit(0); }

for (const p of set.filter(p => !only.length || only.includes(p.id))) {
  const f = path.join(outDir, `${p.id}.json`);
  if (fs.existsSync(f) && !process.env.FORCE) continue;
  const text = fs.readFileSync(path.join(root, "data/posts", `${p.id}.txt`), "utf8");
  const r = run(p, text);
  const raw = r.env?.structured_output ?? null;
  const rec = { id: p.id, model: MODEL, ms: r.ms, exit: r.exit, raw, guarded: raw ? guard(raw, text) : null, usage: r.env?.usage ?? null, modelsUsed: Object.keys(r.env?.modelUsage ?? {}), cost_usd: r.env?.total_cost_usd ?? null, is_error: r.env?.is_error ?? null, stderr: r.stderr || undefined };
  fs.writeFileSync(f, JSON.stringify(rec, null, 1));
  console.log(p.id, r.ms, r.exit, JSON.stringify(rec.guarded)?.slice(0, 220) ?? `NO OUTPUT ${JSON.stringify(r.env)?.slice(0, 300)} ${r.stderr}`);
}
