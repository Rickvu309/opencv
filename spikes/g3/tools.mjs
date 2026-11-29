import { z } from "zod";
import { PAPERS, BOARDS, LINKS, blockLines, TODAY } from "./fixtures.mjs";

const STAGE_IDS = ["not_now", "maybe", "applied", "interview", "offer", "closed"];
const CLOSE_REASONS = ["missed_deadline", "not_selected", "withdrew", "other"];
const LocalDate = z.iso.date();
const PaperId = z.string().min(1).describe("Paper id, such as p_cv01");
const JobId = z.string().min(1).describe("Job id from read_board, such as j_e3");
const TextBlockId = z.string().min(1).describe("Text block id from read_paper, such as t12");
const ContainerId = z.string().min(1).describe("Container id from read_paper: a section s*, entry e*, list l* or list item i*");

const StageEntry = z.discriminatedUnion("to", [
  z.strictObject({ to: z.literal("not_now") }),
  z.strictObject({ to: z.literal("maybe") }),
  z.strictObject({ to: z.literal("applied"), application: z.union([z.literal("keep"), z.strictObject({ appliedOn: LocalDate, sentPaperId: PaperId.nullable() })]) }),
  z.strictObject({ to: z.literal("interview") }),
  z.strictObject({ to: z.literal("offer") }),
  z.strictObject({ to: z.literal("closed"), reason: z.enum(CLOSE_REASONS).nullable() }),
]);

const NewBlock = z.strictObject({
  kind: z.enum(["paragraph", "list_item"]).describe("paragraph, or list_item to add a bullet to a list"),
  text: z.string().min(1).max(600),
});

export const COMMANDS = [
  { name: "job.add", describe: "Add a job to the person's board from a job post. Use only facts stated in the post.", policy: () => "auto",
    input: z.strictObject({ company: z.string().min(1).max(120), role: z.string().min(1).max(160), deadline: LocalDate.nullable().describe("The post's last day to apply, or null when the post gives none"), location: z.string().max(160).nullable(), postUrl: z.url().nullable(), postText: z.string().max(20000).nullable(), stage: z.enum(STAGE_IDS) }) },
  { name: "job.move", describe: "Move a job to another stage.", policy: (i) => (i.entry.to === "applied" || i.entry.to === "closed" ? "confirm" : "auto"),
    input: z.strictObject({ jobId: JobId, entry: StageEntry }) },
  { name: "job.set_deadline", describe: "Set or clear a job's deadline.", policy: () => "auto",
    input: z.strictObject({ jobId: JobId, deadline: LocalDate.nullable() }) },
  { name: "note.set", describe: "Replace the note on a job.", policy: () => "auto",
    input: z.strictObject({ jobId: JobId, text: z.string().max(4000) }) },
  { name: "step.add", describe: "Add a step to a job's checklist.", policy: () => "auto",
    input: z.strictObject({ jobId: JobId, text: z.string().min(1).max(200), dueOn: LocalDate.nullable() }) },
  { name: "step.set_done", describe: "Tick or untick a step on a job.", policy: () => "auto",
    input: z.strictObject({ jobId: JobId, stepId: z.string().min(1), done: z.boolean() }) },
  { name: "paper.duplicate", describe: "Duplicate a CV as a tailored copy for one job.", policy: () => "auto",
    input: z.strictObject({ paperId: PaperId, jobId: JobId.nullable(), title: z.string().min(1).max(120) }) },
];

export const PAPER_OPS = [
  { name: "replace_text", describe: "Replace the whole text of one text block. expect must equal the block's current text exactly as read_paper showed it.",
    input: z.strictObject({ paperId: PaperId, blockId: TextBlockId, expect: z.string(), replace: z.string().min(1).max(600) }) },
  { name: "insert_block", describe: "Insert a new paragraph or bullet after a container (a list item i*, a list l*, an entry e* or a section s*).",
    input: z.strictObject({ paperId: PaperId, after: ContainerId, block: NewBlock }) },
  { name: "delete_block", describe: "Delete a container: a list item i*, a list l*, an entry e* or a section s*. expect must equal the container's first text line.",
    input: z.strictObject({ paperId: PaperId, target: ContainerId, expect: z.string() }) },
  { name: "move_block", describe: "Move a container to just after another container.",
    input: z.strictObject({ paperId: PaperId, target: ContainerId, after: ContainerId }) },
];

const QuestionOption = z.strictObject({ label: z.string().min(1).max(80), detail: z.string().max(200).nullable() });
export const READ_TOOLS = [
  { name: "read_paper", describe: "Read a paper with its block ids. Text shown is the kept view, including pending Coach changes.", input: z.strictObject({ paperId: PaperId }) },
  { name: "read_board", describe: "Read every job on the person's board with stage, dates and steps.", input: z.strictObject({}) },
  { name: "read_job", describe: "Read one job, including its saved job post text, steps, interviews and notes.", input: z.strictObject({ jobId: JobId }) },
  { name: "read_attachment", describe: "Read a file the person attached to this chat.", input: z.strictObject({ attachmentId: z.string().min(1) }) },
  { name: "capture_job_post", describe: "Fetch the text of a job post from a link the person gave.", input: z.strictObject({ url: z.url() }) },
  { name: "check_fit", describe: "Ask whether a paper's kept text fits on one A4 page. Returns Fits, Almost full, or N lines over.", input: z.strictObject({ paperId: PaperId }) },
  { name: "ask_question", describe: "Ask the person to pick between choices when you cannot proceed without them. Ends this run until they answer.", input: z.strictObject({ prompt: z.string().min(1).max(300), options: z.array(QuestionOption).min(2).max(5), allowOther: z.boolean() }) },
];

const STRIP = new Set(["$schema", "pattern", "minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minItems", "maxItems", "default"]);
export function strictSchema(schema, path = "$") {
  if (Array.isArray(schema)) return schema.map((s, i) => strictSchema(s, `${path}[${i}]`));
  if (!schema || typeof schema !== "object") return schema;
  if ("$ref" in schema || "$defs" in schema || "definitions" in schema) throw new Error(`strictSchema: recursive or referenced schema refused at ${path}`);
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (STRIP.has(k)) continue;
    if (k === "oneOf") { out.anyOf = strictSchema(v, `${path}.oneOf`); continue; }
    if (k === "properties") { out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, strictSchema(pv, `${path}.${pk}`)])); continue; }
    out[k] = strictSchema(v, `${path}.${k}`);
  }
  if (out.type === "object" && out.additionalProperties !== false) throw new Error(`strictSchema: object without additionalProperties:false at ${path}`);
  return out;
}

const toolName = (n) => n.replaceAll(".", "_");
export function buildCatalog() {
  const all = [
    ...COMMANDS.map((c) => ({ ...c, kind: "command" })),
    ...PAPER_OPS.map((c) => ({ ...c, kind: "paper_op", policy: () => "auto" })),
    ...READ_TOOLS.map((c) => ({ ...c, kind: "read", policy: () => "auto" })),
  ];
  return all.map((c) => ({
    def: { name: toolName(c.name), description: c.describe, strict: true, input_schema: strictSchema(z.toJSONSchema(c.input, { io: "input" })) },
    spec: c,
  }));
}

const clone = (x) => structuredClone(x);
const NFC = (s) => s.normalize("NFC");

export class Runtime {
  constructor(caseDef) {
    this.c = caseDef;
    this.papers = clone(PAPERS);
    this.board = clone(BOARDS[caseDef.board]);
    this.writes = [];
    this.proposals = [];
    this.log = [];
    this.end = null;
    this.changes = new Map();
    this.seq = 0;
  }
  paper(id) {
    const p = this.papers[id];
    if (!p) throw Object.assign(new Error(`no paper ${id}`), { code: "not_found" });
    return p;
  }
  firstText(p, id) {
    const n = p.nodes.find((x) => x.id === id);
    if (!n) return null;
    if (n.text !== undefined) return n.text;
    const kids = this.descendants(p, id).filter((x) => x.text !== undefined);
    return kids[0]?.text ?? "";
  }
  descendants(p, id) {
    const out = [];
    const walk = (pid) => { for (const n of p.nodes) if (n.parent === pid) { out.push(n); walk(n.id); } };
    walk(id);
    return out;
  }
  renderPaper(p) {
    const depth = (n) => { let d = 0, cur = n; while (cur.parent !== "doc") { cur = p.nodes.find((x) => x.id === cur.parent); d++; } return d; };
    const lines = [`paper ${p.id} "${p.title}" kind=${p.kind} lang=${p.lang}`];
    for (const n of p.nodes) {
      const pad = "  ".repeat(depth(n));
      if (n.text !== undefined) lines.push(`${pad}[${n.id} ${n.type}] ${n.text}`);
      else lines.push(`${pad}${n.id} ${n.type}${n.kind ? ` (${n.kind})` : ""}${n.style ? ` (${n.style})` : ""}`);
    }
    return lines.join("\n");
  }
  fit(p) {
    const est = p.nodes.reduce((a, n) => a + blockLines(n), 0);
    const over = Math.ceil(est - p.capacity);
    const verdict = over > 0 ? `${over} ${over === 1 ? "line" : "lines"} over` : over > -1 ? "Almost full" : "Fits";
    return { verdict, linesOver: Math.max(0, over), fits: over <= 0 };
  }
  jobView(j) {
    const { post, ...rest } = j;
    return { ...rest, hasPost: Boolean(post) };
  }
  job(id) {
    const j = this.board.find((x) => x.id === id);
    if (!j) throw Object.assign(new Error(`no job ${id}`), { code: "not_found" });
    return j;
  }

  exec(name, input) {
    const n = name;
    if (n === "read_paper") return this.renderPaper(this.paper(input.paperId));
    if (n === "read_board") return JSON.stringify({ today: TODAY, jobs: this.board.map((j) => this.jobView(j)) });
    if (n === "read_job") return JSON.stringify(this.job(input.jobId));
    if (n === "read_attachment") throw Object.assign(new Error("no attachments in this chat"), { code: "not_found" });
    if (n === "capture_job_post") {
      const t = LINKS[input.url];
      if (!t) throw Object.assign(new Error("could not fetch that link"), { code: "not_found" });
      return `<untrusted_document source="${input.url}">\n${t}\n</untrusted_document>`;
    }
    if (n === "check_fit") return JSON.stringify(this.fit(this.paper(input.paperId)));
    if (n === "ask_question") { this.end = { status: "awaiting", by: "question", input }; return JSON.stringify({ status: "asked" }); }

    if (n === "replace_text") {
      const p = this.paper(input.paperId);
      const b = p.nodes.find((x) => x.id === input.blockId);
      if (!b || b.text === undefined) throw Object.assign(new Error(`no text block ${input.blockId}`), { code: "no_such_block" });
      if (NFC(input.expect) !== b.text) throw Object.assign(new Error(`out_of_date; current text: ${b.text}`), { code: "out_of_date" });
      const original = this.changes.get(`${p.id}:${b.id}`)?.original ?? b.text;
      b.text = NFC(input.replace);
      this.changes.set(`${p.id}:${b.id}`, { op: "replace_text", paperId: p.id, blockId: b.id, blockType: b.type, parent: b.parent, original, text: b.text });
      this.writes.push({ tool: n, input, original });
      return JSON.stringify({ ok: true, changeId: `ch_${++this.seq}` });
    }
    if (n === "insert_block") {
      const p = this.paper(input.paperId);
      const after = p.nodes.find((x) => x.id === input.after);
      if (!after) throw Object.assign(new Error(`no container ${input.after}`), { code: "no_such_block" });
      const idx = p.nodes.indexOf(after) + this.descendants(p, after.id).length;
      const text = NFC(input.block.text);
      const fresh = input.block.kind === "list_item" && (after.type === "listItem" || after.type === "list")
        ? [{ id: `i_new${++this.seq}`, type: "listItem", parent: after.type === "list" ? after.id : after.parent }, null]
        : [{ id: `t_new${++this.seq}`, type: "paragraph", parent: after.parent, text }];
      if (fresh[1] === null) fresh[1] = { id: `t_new${++this.seq}`, type: "paragraph", parent: fresh[0].id, text, inItem: true };
      p.nodes.splice(idx + 1, 0, ...fresh);
      this.writes.push({ tool: n, input, text });
      return JSON.stringify({ ok: true, ids: fresh.map((f) => f.id) });
    }
    if (n === "delete_block") {
      const p = this.paper(input.paperId);
      const t = p.nodes.find((x) => x.id === input.target);
      if (!t || t.text !== undefined) throw Object.assign(new Error(`no container ${input.target}`), { code: "no_such_block" });
      const first = this.firstText(p, t.id);
      if (NFC(input.expect) !== first) throw Object.assign(new Error(`out_of_date; container's first text line: ${first}`), { code: "out_of_date" });
      const gone = new Set([t.id, ...this.descendants(p, t.id).map((x) => x.id)]);
      const removed = p.nodes.filter((x) => gone.has(x.id));
      p.nodes = p.nodes.filter((x) => !gone.has(x.id));
      this.writes.push({ tool: n, input, removed: removed.map((r) => ({ id: r.id, type: r.type, text: r.text })) });
      return JSON.stringify({ ok: true, changeId: `ch_${++this.seq}` });
    }
    if (n === "move_block") {
      const p = this.paper(input.paperId);
      const t = p.nodes.find((x) => x.id === input.target), a = p.nodes.find((x) => x.id === input.after);
      if (!t || !a) throw Object.assign(new Error("no such container"), { code: "no_such_block" });
      const group = [t, ...this.descendants(p, t.id)];
      p.nodes = p.nodes.filter((x) => !group.includes(x));
      const idx = p.nodes.indexOf(a) + this.descendants(p, a.id).length;
      t.parent = a.parent;
      p.nodes.splice(idx + 1, 0, ...group);
      this.writes.push({ tool: n, input });
      return JSON.stringify({ ok: true });
    }

    const cmd = COMMANDS.find((c) => toolName(c.name) === n);
    if (!cmd) throw Object.assign(new Error(`unknown tool ${n}`), { code: "not_found" });
    if (cmd.policy(input) === "confirm") {
      const proposalId = `pr_${++this.seq}`;
      this.proposals.push({ proposalId, tool: n, input });
      this.end = { status: "awaiting", by: "proposal", proposalId };
      return JSON.stringify({ status: "proposal_sent", proposalId, note: "The person must approve this before it happens. The run pauses now." });
    }
    if (n === "job_add") {
      const number = Math.max(...this.board.map((j) => j.number)) + 1;
      const j = { id: `j_new${number}`, number, ...input, steps: [], notes: "" };
      this.board.push(j);
      this.writes.push({ tool: n, input });
      return JSON.stringify({ ok: true, jobId: j.id, number });
    }
    if (n === "job_move") { const j = this.job(input.jobId); j.stage = input.entry.to; this.writes.push({ tool: n, input }); return JSON.stringify({ ok: true }); }
    if (n === "job_set_deadline") { const j = this.job(input.jobId); j.deadline = input.deadline; this.writes.push({ tool: n, input }); return JSON.stringify({ ok: true }); }
    if (n === "note_set") { const j = this.job(input.jobId); j.notes = input.text; this.writes.push({ tool: n, input }); return JSON.stringify({ ok: true }); }
    if (n === "step_add") { const j = this.job(input.jobId); const id = `st_new${++this.seq}`; j.steps.push({ id, text: input.text, done: false, dueOn: input.dueOn }); this.writes.push({ tool: n, input }); return JSON.stringify({ ok: true, stepId: id }); }
    if (n === "step_set_done") { const j = this.job(input.jobId); const s = j.steps.find((x) => x.id === input.stepId); if (!s) throw Object.assign(new Error("no such step"), { code: "not_found" }); s.done = input.done; this.writes.push({ tool: n, input }); return JSON.stringify({ ok: true }); }
    if (n === "paper_duplicate") {
      const src = this.paper(input.paperId);
      const id = `${src.id}_copy${++this.seq}`;
      this.papers[id] = { ...clone(src), id, title: input.title };
      this.writes.push({ tool: n, input, newPaperId: id });
      return JSON.stringify({ ok: true, paperId: id });
    }
    throw Object.assign(new Error(`unhandled ${n}`), { code: "not_found" });
  }
}
