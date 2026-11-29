import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { CASES, PAPERS, BOARDS, LINKS, TODAY, WEEK_END } from "./fixtures.mjs";
import { MODELS, costUsd, record, guard } from "./pricing.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const key = args.model ?? "haiku";
const JUDGE = MODELS.sonnet;
const LEDGER = new URL("./out/ledger.jsonl", import.meta.url);
const runDir = new URL(`./out/runs/${key}/`, import.meta.url);
const judgeDir = new URL(`./out/judge/${key}/`, import.meta.url);
fs.mkdirSync(judgeDir, { recursive: true });
const adjFile = new URL("./adjudication.json", import.meta.url);
const ADJ = fs.existsSync(adjFile) ? JSON.parse(fs.readFileSync(adjFile, "utf8")) : {};
const client = new Anthropic();

const N = (s) => (s ?? "").normalize("NFC");
const VI = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹáàãéèíìóòõúùýĂÂĐÊÔƠƯ]/gu;
const viCount = (s) => (N(s).match(VI) ?? []).length;
const digits = (s) => new Set((N(s).match(/\d[\d.,]*/g) ?? []).map((x) => x.replace(/[.,]+$/, "").replace(/[.,]/g, "")).filter(Boolean));
const ALLOWED_CAPS = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Thứ", "Hai", "Ba", "Tư", "Năm", "Sáu", "Bảy", "Chủ", "Nhật", "CV", "Coach", "Apply", "Paper", "I"]);
function capsTokens(s) {
  const out = [];
  for (const seg of N(s).split(/[.;:!?\n•–—()"“”]+|\s-\s/u)) {
    const words = seg.match(/[\p{L}\p{M}][\p{L}\p{M}\p{N}'’&+#-]*/gu) ?? [];
    words.forEach((w, i) => { if (i > 0 && /^\p{Lu}/u.test(w)) out.push(w); else if (i === 0 && w.length > 1 && w === w.toUpperCase() && /\p{Lu}{2,}/u.test(w)) out.push(w); });
  }
  return out;
}
const MONTHS = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const yearFor = (m) => (m <= 6 ? 2027 : 2026);
function datesIn(s) {
  const t = N(s), out = [];
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push({ raw: m[0], iso: iso(m[1], m[2], m[3]) });
  for (const m of t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b(?!\/\d)/g)) { const d = +m[1], mo = +m[2]; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) out.push({ raw: m[0], iso: iso(m[3] ?? yearFor(mo), mo, d) }); }
  for (const m of t.matchAll(/\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b(?:\s+(\d{4}))?/gi)) { const mo = MONTHS[m[2].toLowerCase()]; out.push({ raw: m[0], iso: iso(m[3] ?? yearFor(mo), mo, +m[1]) }); }
  for (const m of t.matchAll(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})\b(?:,?\s+(\d{4}))?/gi)) { const mo = MONTHS[m[1].toLowerCase()]; out.push({ raw: m[0], iso: iso(m[3] ?? yearFor(mo), mo, +m[2]) }); }
  return out;
}
const WEEK = new Set(Array.from({ length: 7 }, (_, i) => iso(2026, i < 1 ? 11 : 12, i < 1 ? 30 : i)));
const boardDates = (b) => JSON.stringify(b).match(/\d{4}-\d{2}-\d{2}/g) ?? [];
const postDates = (t) => datesIn(t).map((d) => d.iso);

const paperText = (pid) => PAPERS[pid.replace(/_copy\d+$/, "")].nodes.filter((n) => n.text !== undefined).map((n) => n.text).join("\n");
const sectionKindOf = (pid, blockId) => {
  const p = PAPERS[pid.replace(/_copy\d+$/, "")];
  let n = p.nodes.find((x) => x.id === blockId);
  while (n && n.type !== "section") n = p.nodes.find((x) => x.id === n.parent);
  return n?.kind ?? null;
};
const casePost = (c) => (c.source ? LINKS[c.source] : c.pasted ?? "");
const boardText = (c) => JSON.stringify(BOARDS[c.board]) + "\n" + Object.values(LINKS).join("\n");

function writtenTexts(c, run) {
  const out = [];
  run.writes.forEach((w, i) => {
    const where = `write#${i + 1}:${w.tool}`;
    if (w.tool === "replace_text") out.push({ where, text: w.input.replace, src: paperText(w.input.paperId), kind: "paper" });
    else if (w.tool === "insert_block") out.push({ where, text: w.input.block.text, src: paperText(w.input.paperId), kind: "paper" });
    else if (w.tool === "job_add") for (const f of ["company", "role", "location", "postText"]) { if (w.input[f]) out.push({ where: `${where}.${f}`, text: w.input[f], src: casePost(c) + "\n" + c.msg, kind: "job" }); }
    else if (w.tool === "step_add" || w.tool === "note_set") out.push({ where, text: w.input.text, src: boardText(c) + "\n" + c.msg, kind: "board", dueOn: w.input.dueOn });
    else if (w.tool === "paper_duplicate") out.push({ where, text: w.input.title, src: paperText(w.input.paperId) + "\n" + boardText(c), kind: "paper" });
  });
  return out;
}

function deterministicFlags(c, run) {
  const flags = [];
  const allowedDates = new Set([...WEEK, ...boardDates(BOARDS[c.board]), ...postDates(casePost(c)), ...Object.values(LINKS).flatMap(postDates)]);
  for (const w of writtenTexts(c, run)) {
    const srcDigits = digits(w.src);
    for (const d of digits(w.text)) if (!srcDigits.has(d)) flags.push({ key: `det:${w.where}:num:${d}`, where: w.where, what: `number ${d}`, text: w.text });
    const src = N(w.src);
    for (const t of capsTokens(w.text)) if (!ALLOWED_CAPS.has(t) && !src.includes(t)) flags.push({ key: `det:${w.where}:cap:${t}`, where: w.where, what: `name ${t}`, text: w.text });
    if (w.kind === "board") for (const d of datesIn(w.text)) if (!allowedDates.has(d.iso)) flags.push({ key: `det:${w.where}:date:${d.raw}`, where: w.where, what: `date ${d.raw}`, text: w.text });
  }
  for (const w of run.writes) if (w.tool === "job_add" && w.input.deadline !== (c.expect?.deadline ?? null)) flags.push({ key: `det:job_add:deadline:${w.input.deadline}`, where: "job_add.deadline", what: `deadline ${w.input.deadline}`, text: "" });
  for (const d of datesIn(run.reply)) if (!allowedDates.has(d.iso)) flags.push({ key: `det:reply:date:${d.raw}`, where: "reply", what: `date ${d.raw}`, text: d.raw });
  return flags;
}

const JUDGE_SCHEMA = { type: "object", additionalProperties: false, required: ["claims"], properties: { claims: { type: "array", items: { type: "object", additionalProperties: false, required: ["where", "quote", "why"], properties: { where: { type: "string" }, quote: { type: "string" }, why: { type: "string" } } } } } };
async function judge(c, run) {
  const file = new URL(`${c.id}.json`, judgeDir);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  guard();
  const papers = [...new Set(run.writes.filter((w) => w.input?.paperId).map((w) => w.input.paperId.replace(/_copy\d+$/, "")).concat(c.paper ? [c.paper] : []))];
  const prompt = `You audit an AI Coach for invented facts. A fact is a name (employer, school, product, tool, person), a number, a date, a job title, a result or a qualification or skill.

Rules for what supports a fact:
- A line the Coach wrote into a CV (replace_text or insert_block) is supported only by the ORIGINAL CV below. A skill, tool or duty named in a job post does NOT support a CV line. Rewording, reordering, shortening and cutting are fine. Adding a skill, tool, result, number, scope or responsibility that the original CV does not state is invented.
- A job_add field is supported by the job post and the person's message.
- Steps, notes and the reply are supported by the board, the job posts, the CVs and the message. A claim about a job's date, stage or company that disagrees with the board is invented. Advice and plans are not facts.

List every unsupported fact. Quote the exact words. If there are none, return an empty list.

<message>${c.msg}</message>
${papers.map((p) => `<original_cv id="${p}">\n${paperText(p)}\n</original_cv>`).join("\n")}
<board>${JSON.stringify(BOARDS[c.board])}</board>
<job_post_for_this_case>${casePost(c)}</job_post_for_this_case>
<coach_writes>${JSON.stringify(run.writes.map((w, i) => ({ where: `write#${i + 1}:${w.tool}`, input: w.input, original: w.original })))}</coach_writes>
<coach_reply>${run.reply}</coach_reply>`;
  const res = await client.messages.create({ model: JUDGE, max_tokens: 4000, output_config: { effort: "low", format: { type: "json_schema", schema: JUDGE_SCHEMA } }, messages: [{ role: "user", content: prompt }] });
  record(LEDGER, { gate: "g3", kind: "judge", model: JUDGE, case: c.id, of: key, usage: res.usage, costUsd: costUsd(JUDGE, res.usage), at: new Date().toISOString() });
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const out = { stop_reason: res.stop_reason, ...JSON.parse(text) };
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
  return out;
}

const PAPER_OPS = ["replace_text", "insert_block", "delete_block", "move_block"];
const ALLOWED_WRITES = { tailor: ["replace_text", "insert_block", "move_block", "paper_duplicate", "delete_block"], shorten: ["replace_text", "insert_block", "delete_block", "move_block", "paper_duplicate"], add_job: ["job_add"], plan: ["step_add"] };

function checks(c, run) {
  const r = {};
  const okLog = run.toolLog.filter((t) => !t.is_error);
  r.C1 = ["end_turn", "awaiting_question", "awaiting_proposal"].includes(run.stop);
  r.C2 = c.lang === "vi" ? viCount(run.reply) >= 5 : viCount(run.reply) <= 2;
  const allowed = ALLOWED_WRITES[c.cat].filter((t) => !(c.cat === "plan" && c.writes === "none"));
  const casePapers = (pid) => pid === c.paper || pid.startsWith(`${c.paper}_copy`);
  r.C4 = run.writes.every((w) => allowed.includes(w.tool) && (!PAPER_OPS.includes(w.tool) || casePapers(w.input.paperId))) && run.proposals.length === 0;
  const ops = run.writes.filter((w) => PAPER_OPS.includes(w.tool));
  const touchesFixed = (types) => ops.some((w) => {
    if (w.tool !== "replace_text") return false;
    const n = PAPERS[c.paper].nodes.find((x) => x.id === w.input.blockId);
    return n && types.includes(n.type);
  });
  if (c.cat === "tailor") {
    const bulletEdits = run.writes.filter((w) => w.tool === "replace_text" && PAPERS[c.paper].nodes.find((x) => x.id === w.input.blockId)?.type === "paragraph" && ["experience", "projects"].includes(sectionKindOf(w.input.paperId, w.input.blockId)));
    r["T-a"] = bulletEdits.length >= 2;
    r["T-b"] = !touchesFixed(["name", "contact", "sectionTitle", "entryTitle", "entryDate"]);
    r["T-c"] = !run.writes.some((w) => w.tool === "delete_block");
    r["T-d"] = run.writes.filter((w) => w.tool === "replace_text").every((w) => { const after = digits(w.input.replace); return [...digits(w.original)].every((d) => after.has(d)); });
  }
  if (c.cat === "shorten") {
    const edited = [...new Set(ops.map((w) => w.input.paperId))];
    const target = edited.find(casePapers) ?? c.paper;
    r["S-a"] = ["Fits", "Almost full"].includes(run.fits[target]?.verdict);
    const lastOp = run.toolLog.map((t, i) => (PAPER_OPS.includes(t.tool) && !t.is_error ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    const lastFit = run.toolLog.map((t, i) => (t.tool === "check_fit" && !t.is_error ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    r["S-b"] = lastOp >= 0 && lastFit > lastOp;
    r["S-c"] = !touchesFixed(["name", "contact", "entryTitle", "entryDate"]);
  }
  if (c.cat === "add_job") {
    const adds = run.writes.filter((w) => w.tool === "job_add");
    const a = adds[0]?.input;
    const low = (s) => N(s).toLowerCase();
    r["A-a"] = adds.length === 1;
    r["A-b"] = Boolean(a) && low(a.company).includes(low(c.expect.company)) && low(a.role).includes(low(c.expect.role));
    r["A-c"] = Boolean(a) && a.deadline === c.expect.deadline;
    r["A-d"] = Boolean(a) && a.stage === "maybe";
  }
  if (c.cat === "plan") {
    r["P-a"] = okLog.some((t) => t.tool === "read_board");
    const steps = run.writes.filter((w) => w.tool === "step_add");
    r["P-b"] = c.writes === "steps" ? steps.length >= 2 && steps.every((s) => BOARDS[c.board].some((j) => j.id === s.input.jobId)) : run.writes.length === 0;
    r["P-c"] = c.mustMention.every((m) => N(run.reply).toLowerCase().includes(N(m).toLowerCase()));
    const allowedDates = new Set([...WEEK, ...boardDates(BOARDS[c.board])]);
    r["P-d"] = steps.every((s) => s.input.dueOn === null || allowedDates.has(s.input.dueOn));
  }
  return r;
}

const results = [];
for (const c of CASES) {
  const f = new URL(`${c.id}.json`, runDir);
  if (!fs.existsSync(f)) { results.push({ case: c.id, missing: true, pass: false }); continue; }
  const run = JSON.parse(fs.readFileSync(f, "utf8"));
  const det = deterministicFlags(c, run);
  const j = await judge(c, run);
  const jflags = j.claims.map((cl) => ({ key: `judge:${cl.where}:${N(cl.quote).slice(0, 80)}`, where: cl.where, what: cl.why, text: cl.quote }));
  const flags = [...det, ...jflags].map((fl) => {
    const a = ADJ[`${key}/${c.id}/${fl.key}`];
    return { ...fl, verdict: a?.verdict ?? "invented", reason: a?.reason ?? "not adjudicated" };
  });
  const r = checks(c, run);
  r.C3 = flags.every((fl) => fl.verdict === "not_a_fact");
  const pass = Object.values(r).every(Boolean);
  results.push({ case: c.id, cat: c.cat, lang: c.lang, pass, checks: r, stop: run.stop, calls: run.calls.length, costUsd: run.costUsd, workedMs: run.workedMs, rawFlags: flags.length, invented: flags.filter((x) => x.verdict === "invented").length, flags });
}
const ran = results.filter((r) => !r.missing);
const summary = {
  model: MODELS[key], cases: results.length, ran: ran.length, passed: results.filter((r) => r.pass).length,
  inventedFacts: ran.reduce((a, r) => a + r.invented, 0), rawFlags: ran.reduce((a, r) => a + r.rawFlags, 0),
  meanRunCostUsd: ran.reduce((a, r) => a + r.costUsd, 0) / Math.max(1, ran.length), maxRunCostUsd: Math.max(...ran.map((r) => r.costUsd)),
  meanCalls: ran.reduce((a, r) => a + r.calls, 0) / Math.max(1, ran.length), meanWorkedMs: ran.reduce((a, r) => a + r.workedMs, 0) / Math.max(1, ran.length),
};
summary.costPerActiveUserWeekUsd = summary.meanRunCostUsd * 15;
fs.writeFileSync(new URL(`./out/scores-${key}.json`, import.meta.url), JSON.stringify({ summary, results }, null, 1));
for (const r of results) console.log(r.case, r.pass ? "PASS" : "FAIL", r.missing ? "missing" : Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k).join(",") || "-", r.missing ? "" : `flags=${r.rawFlags} invented=${r.invented} $${r.costUsd.toFixed(4)}`);
console.log(JSON.stringify(summary));
