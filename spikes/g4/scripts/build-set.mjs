import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const pool = JSON.parse(fs.readFileSync(path.join(root, "data/pool.json"), "utf8"));
const tfDir = path.join(process.env.HOME, "tmp/g4/tf");
const postsDir = path.join(root, "data/posts");
fs.mkdirSync(postsDir, { recursive: true });
const DROP = { "facebook-06": "one post lists 8 roles; a job card holds one role, so it is not a single job post", "facebook-09": "app launch notice, not a job post", "facebook-04": "login wall, no post text", "facebook-07": "group rules post, not a job post" };
const RESITE = { "itviec-01": { id: "facebook-10", site: "facebook", note: "found while looking for an ITviec mirror; it is a different job, a Facebook group post" } };
const CAP = 8000;
const redact = s => s
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
  .replace(/(\+?84|0)[\s.-]?\d{2,3}[\s.-]?\d{3}[\s.-]?\d{3,4}\b/g, "[phone]");
const set = [], dropped = [];
for (const p of pool) {
  const f = path.join(tfDir, `${p.id}.json`);
  if (!fs.existsSync(f)) { const e = path.join(tfDir, `${p.id}.err.json`); dropped.push({ ...p, reason: fs.existsSync(e) ? JSON.parse(fs.readFileSync(e, "utf8")).error : "no text" }); continue; }
  if (DROP[p.id]) { dropped.push({ ...p, reason: DROP[p.id] }); continue; }
  const r = JSON.parse(fs.readFileSync(f, "utf8"));
  const e = { ...p, ...(RESITE[p.id] ? { ...RESITE[p.id], url: p.pasteUrl, pasteUrl: undefined } : {}), sourceId: p.id, textFrom: p.pasteUrl && !p.pasteUrl.includes("linkedin.com") ? "public mirror" : "tinyfish fetch of the post url", textUrl: p.pasteUrl ?? p.url };
  const roleHint = String(r.title ?? "").replace(/^(Tuyển dụng|Tuyển|Recruiting)\s+/i, "").split(/ tại | at | làm việc tại | — | \| | ở /)[0].trim();
  const lower = r.text.toLowerCase();
  const anchors = [roleHint.length > 3 ? lower.indexOf(roleHint.toLowerCase()) : -1, lower.indexOf("hạn ứng tuyển"), lower.indexOf("mô tả công việc")].filter(i => i >= 0);
  const at = anchors.length ? Math.min(...anchors) : -1;
  const start = r.text.length > CAP && at > 800 ? at - 800 : 0;
  if (RESITE[p.id]) e.textFrom = "tinyfish fetch of the post url";
  const text = redact(r.text.slice(start)).slice(0, CAP);
  fs.writeFileSync(path.join(postsDir, `${e.id}.txt`), text);
  set.push({ id: e.id, site: e.site, url: e.url, textUrl: e.textUrl, textFrom: e.textFrom, sourceId: e.sourceId, note: e.note, chars: text.length, trimStart: start });
}
fs.writeFileSync(path.join(root, "data/set.json"), JSON.stringify(set, null, 1));
fs.writeFileSync(path.join(root, "data/dropped.json"), JSON.stringify(dropped, null, 1));
console.log("set", set.length, Object.entries(Object.groupBy(set, x => x.site)).map(([k, v]) => `${k}:${v.length}`).join(" "), "dropped", dropped.length);
