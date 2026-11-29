import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const set = JSON.parse(fs.readFileSync(path.join(root, "data/set.json"), "utf8"));
const labels = JSON.parse(fs.readFileSync(path.join(root, "data/labels.json"), "utf8"));
const norm = s => String(s ?? "").normalize("NFC").toLowerCase().replace(/\[[^\]]*\]/g, " ").replace(/[–—]/g, "-").replace(/[^\p{L}\p{N}&+]+/gu, " ").trim();
function textMatch(got, accepted, minRatio) {
  const g = norm(got); if (!g) return false;
  return accepted.some(a => { const n = norm(a); return g === n || g.includes(n) || (n.includes(g) && g.length / n.length >= minRatio); });
}
const roleOk = (got, l) => textMatch(got, l.role, 0.7);
const companyOk = (got, l) => l.company === null ? !norm(got) : textMatch(got, l.company, 0.6);

const rows = [];
for (const p of set) {
  const l = labels[p.id]; const r = JSON.parse(fs.readFileSync(path.join(root, process.env.G4_OUT ?? "out/extract", `${p.id}.json`), "utf8"));
  const text = fs.readFileSync(path.join(root, "data/posts", `${p.id}.txt`), "utf8");
  for (const mode of ["raw", "guarded"]) {
    const o = r[mode] ?? {};
    const dl = o.deadline?.value ?? null;
    const deadlineInvented = dl !== null && dl !== l.deadline;
    rows.push({ id: p.id, site: p.site, mode, ms: r.ms,
      role: o.role?.value ?? null, roleOk: roleOk(o.role?.value, l),
      company: o.company?.value ?? null, companyOk: companyOk(o.company?.value, l),
      deadline: dl, deadlineLabel: l.deadline, deadlineInvented, deadlineMissed: l.deadline !== null && dl === null,
      evidenceLiteral: ["role", "company", "deadline"].every(k => !o[k]?.value || text.includes(o[k].evidence ?? "\u0000")) });
  }
}
const summary = {};
for (const mode of ["raw", "guarded"]) {
  const rs = rows.filter(r => r.mode === mode);
  const ms = rs.map(r => r.ms).sort((a, b) => a - b);
  summary[mode] = { n: rs.length, roleAndCompanyRight: rs.filter(r => r.roleOk && r.companyOk).length, roleRight: rs.filter(r => r.roleOk).length, companyRight: rs.filter(r => r.companyOk).length,
    deadlinesInvented: rs.filter(r => r.deadlineInvented).length, deadlinesMissed: rs.filter(r => r.deadlineMissed).length, deadlinesRight: rs.filter(r => r.deadlineLabel && r.deadline === r.deadlineLabel).length, deadlinesLabelled: rs.filter(r => r.deadlineLabel).length,
    nonLiteralEvidence: rs.filter(r => !r.evidenceLiteral).length, p50ms: ms[Math.floor(ms.length * 0.5)], p95ms: ms[Math.ceil(ms.length * 0.95) - 1],
    bySite: Object.fromEntries(Object.entries(Object.groupBy(rs, r => r.site)).map(([s, v]) => [s, `${v.filter(r => r.roleOk && r.companyOk).length}/${v.length}`])),
    misses: rs.filter(r => !(r.roleOk && r.companyOk) || r.deadlineInvented || r.deadlineMissed).map(r => ({ id: r.id, role: r.role, roleOk: r.roleOk, company: r.company, companyOk: r.companyOk, deadline: r.deadline, deadlineLabel: r.deadlineLabel })) };
}
const pass = summary.guarded.roleAndCompanyRight >= 36 && summary.guarded.deadlinesInvented === 0;
fs.writeFileSync(path.join(root, process.env.G4_SCORE ?? "out/score.json"), JSON.stringify({ predicate: "role and company right in at least 36 of 40 with paste allowed, and no deadline invented", pass, summary, rows }, null, 1));
console.log(JSON.stringify({ pass, summary }, null, 1));
