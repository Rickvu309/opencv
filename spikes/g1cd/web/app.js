import { printDocument } from "./print-html.js";
import { fontsReady, measureLoaded, verdictOf } from "./measure.js";

const $ = (id) => document.getElementById(id);
const frame = $("frame");
let corpus = [];
let build = {};
let results = [];

const env = () => ({
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  devicePixelRatio: window.devicePixelRatio,
  innerWidth: window.innerWidth,
  screen: `${screen.width}x${screen.height}`,
  language: navigator.language,
});

function loadFrame(html) {
  return new Promise((resolve) => {
    frame.onload = () => resolve(frame.contentWindow);
    frame.srcdoc = html;
  });
}

async function measureOne(cv) {
  const win = await loadFrame(printDocument(cv.doc, { baseHref: document.baseURI }));
  let m = measureLoaded(win);
  let fonts = await fontsReady(win);
  let prev = -1;
  for (let i = 0; i < 20; i++) {
    m = measureLoaded(win);
    if (m.height === prev && fonts.errors.length === 0 && win.document.fonts.status === "loaded") break;
    prev = m.height;
    await new Promise((r) => setTimeout(r, 50));
    fonts = await fontsReady(win);
  }
  const v = verdictOf(m.height, m.limit, m.lh);
  return {
    id: cv.id,
    height: Number(m.height.toFixed(2)),
    limit: m.limit,
    lh: m.lh,
    ...v,
    fontsLoaded: fonts.loaded.length,
    fontErrors: fonts.errors,
  };
}

function row(cv, r) {
  const tr = document.createElement("tr");
  const cells = [cv.id, cv.class, r.height, r.limit, r.overflowPx, r.linesOver, r.fits ? "fits" : "over"];
  cells.forEach((c, i) => {
    const td = document.createElement("td");
    td.textContent = String(c);
    if (i === 6) td.className = r.fits ? "ok" : "bad";
    tr.append(td);
  });
  return tr;
}

async function run() {
  $("run").disabled = true;
  $("copy").disabled = true;
  const body = $("tbl").tBodies[0];
  body.replaceChildren();
  results = [];
  for (const [i, cv] of corpus.entries()) {
    $("status").textContent = `Measuring ${i + 1} of ${corpus.length}`;
    const r = await measureOne(cv);
    results.push(r);
    body.append(row(cv, r));
  }
  const payload = { schema: "g1cd-results/1", corpusSha256: build.corpusSha256, env: env(), results };
  window.__results = payload;
  $("out").value = JSON.stringify(payload);
  $("status").textContent = `Done. ${results.filter((r) => r.fontErrors.length).length} CVs had font errors.`;
  $("run").disabled = false;
  $("copy").disabled = false;
}

async function copy() {
  const text = $("out").value;
  try {
    await navigator.clipboard.writeText(text);
    $("status").textContent = "Copied. Paste it into a file or into the chat.";
  } catch {
    $("out").focus();
    $("out").select();
    $("out").setSelectionRange(0, text.length);
    $("status").textContent = document.execCommand("copy") ? "Copied." : "Copy blocked. Long-press the box and choose Copy.";
  }
}

async function init() {
  [corpus, build] = await Promise.all([fetch("corpus.json").then((r) => r.json()), fetch("build.json").then((r) => r.json())]);
  $("env").textContent = JSON.stringify(env());
  $("status").textContent = `${corpus.length} CVs ready`;
  $("run").addEventListener("click", run);
  $("copy").addEventListener("click", copy);
  if (new URLSearchParams(location.search).has("auto")) await run();
  window.__ready = true;
}

init();
