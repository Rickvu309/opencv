import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const urls = JSON.parse(fs.readFileSync(path.join(root, "data/urls.json"), "utf8"));
const tfDir = path.join(process.env.HOME, "tmp/g4/tf");
const ids = process.argv.slice(2);
const out = {};
for (const u of urls.filter(u => ids.includes(u.id))) {
  const slug = u.url.match(/viec-lam\/([^/]+)\//)?.[1] ?? u.url.match(/it-jobs\/(.+)-\d+$/)?.[1] ?? "";
  const q = `${slug.replace(/-/g, " ")} tuyển dụng`;
  const host = new URL(u.url).hostname.replace(/^www\./, "");
  try {
    const j = JSON.parse(execFileSync("npx", ["-y", "@tiny-fish/cli@latest", "search", "query", q, "--exclude-domains", host], { encoding: "utf8" }));
    out[u.id] = { q, results: (j.results ?? []).slice(0, 6).map(r => ({ url: r.url, title: r.title })) };
  } catch (e) { out[u.id] = { q, error: String(e).slice(0, 200) }; }
  await new Promise(r => setTimeout(r, 2000));
}
fs.writeFileSync(path.join(process.env.HOME, "tmp/g4/mirrors.json"), JSON.stringify(out, null, 1));
for (const [id, v] of Object.entries(out)) { console.log(`## ${id} | ${v.q}`); for (const r of v.results ?? []) console.log(`  ${r.url} | ${r.title?.slice(0, 90)}`); }
