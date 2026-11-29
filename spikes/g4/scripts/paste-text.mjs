import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const urls = JSON.parse(fs.readFileSync(path.join(root, process.env.G4_LIST ?? "data/urls.json"), "utf8"));
const tfDir = path.join(process.env.HOME, "tmp/g4/tf");
fs.mkdirSync(tfDir, { recursive: true });
const norm = s => s.replace(/\/$/, "").replace("://linkedin", "://www.linkedin");
const todo = urls.filter(u => !fs.existsSync(path.join(tfDir, `${u.id}.json`)) && !fs.existsSync(path.join(tfDir, `${u.id}.err.json`)));
for (let i = 0; i < todo.length; i += 10) {
  const batch = todo.slice(i, i + 10);
  let j;
  try { j = JSON.parse(execFileSync("npx", ["-y", "@tiny-fish/cli@latest", "fetch", "content", "get", "--per-url-timeout-ms", "60000", ...batch.map(b => b.pasteUrl ?? b.url)], { encoding: "utf8", maxBuffer: 64e6 })); }
  catch (e) { console.log("batch failed", String(e).slice(0, 200)); continue; }
  for (const b of batch) {
    const r = (j.results ?? []).find(r => [b.url, b.pasteUrl].filter(Boolean).some(x => norm(r.url) === norm(x) || norm(r.final_url ?? "") === norm(x)));
    const e = (j.errors ?? []).find(r => [b.url, b.pasteUrl].filter(Boolean).some(x => norm(r.url) === norm(x)));
    if (r) fs.writeFileSync(path.join(tfDir, `${b.id}.json`), JSON.stringify(r));
    else fs.writeFileSync(path.join(tfDir, `${b.id}.err.json`), JSON.stringify({ id: b.id, url: b.pasteUrl ?? b.url, error: e?.error ?? "missing", at: new Date().toISOString() }));
    console.log(b.id, r ? `ok ${r.text.length} ${JSON.stringify(r.title).slice(0, 80)}` : `ERR ${JSON.stringify(e ?? "missing").slice(0, 160)}`);
  }
  await new Promise(r => setTimeout(r, 5000));
}
