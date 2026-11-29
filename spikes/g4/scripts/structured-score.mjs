import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const labels = JSON.parse(fs.readFileSync(path.join(root, "data/labels.json"), "utf8"));
const { results } = JSON.parse(fs.readFileSync(path.join(root, "out/server-fetch/results.json"), "utf8"));
const norm = s => String(s ?? "").normalize("NFC").toLowerCase().replace(/\[[^\]]*\]/g, " ").replace(/[–—]/g, "-").replace(/[^\p{L}\p{N}&+]+/gu, " ").trim();
const match = (got, acc, r) => !!norm(got) && acc.some(a => { const n = norm(a), g = norm(got); return g === n || g.includes(n) || (n.includes(g) && g.length / n.length >= r); });
const vnDate = iso => { const t = Date.parse(String(iso ?? "").replace(/([+-]\d{2}:\d)$/, "$10")); return Number.isNaN(t) ? null : new Date(t + 7 * 3600e3).toISOString().slice(0, 10); };
const rows = [];
for (const r of results) {
  const l = labels[r.id]; if (!l) continue;
  const s = r.jsonld ? { kind: "jsonld", role: r.jsonld.title, company: r.jsonld.org, date: r.jsonld.validThrough } : r.nextFlight ? { kind: "next_flight", role: r.nextFlight.jobTitle, company: r.nextFlight.companyName, date: r.nextFlight.expiredOn } : null;
  if (!s) continue;
  rows.push({ id: r.id, kind: s.kind, role: s.role, roleOk: match(s.role, l.role, 0.7), company: s.company, companyOk: l.company === null ? !s.company : match(s.company, l.company, 0.6),
    dateRaw: s.date, datePart: s.date?.slice(0, 10) ?? null, dateVietnam: vnDate(s.date), deadlineLabel: l.deadline });
}
const by = Object.groupBy(rows, r => r.kind);
const summary = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, { n: v.length, roleAndCompanyRight: v.filter(r => r.roleOk && r.companyOk).length,
  datePartEqualsLabel: v.filter(r => r.deadlineLabel && r.datePart === r.deadlineLabel).length, vietnamDateEqualsLabel: v.filter(r => r.deadlineLabel && r.dateVietnam === r.deadlineLabel).length, labelled: v.filter(r => r.deadlineLabel).length,
  misses: v.filter(r => !(r.roleOk && r.companyOk)).map(r => ({ id: r.id, role: r.role, company: r.company })) }]));
fs.writeFileSync(path.join(root, "out/structured-score.json"), JSON.stringify({ summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
