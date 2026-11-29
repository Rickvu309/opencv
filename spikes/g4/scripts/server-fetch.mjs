import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const resultsFile = path.join(root, "out/server-fetch/results.json");
const prior = fs.existsSync(resultsFile) && !process.env.FORCE ? JSON.parse(fs.readFileSync(resultsFile, "utf8")).results : [];
const seen = new Set(prior.map(r => r.url));
const list = [...JSON.parse(fs.readFileSync(path.join(root, "data/urls.json"), "utf8")), ...JSON.parse(fs.readFileSync(path.join(root, "data/set.json"), "utf8"))];
const urls = [...new Map(list.map(u => [u.url, u])).values()].filter(u => !seen.has(u.url));
const outDir = path.join(root, "out/server-fetch");
const rawDir = path.join(process.env.HOME, "tmp/g4/raw");
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(rawDir, { recursive: true });

const TIMEOUT_MS = 8000, CAP = 512 * 1024, MAX_REDIRECTS = 4, GAP_MS = 4000;
const UA = "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

async function readCapped(res) {
  const reader = res.body.getReader();
  const chunks = []; let n = 0, truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length; chunks.push(value);
    if (n > CAP) { truncated = true; await reader.cancel(); break; }
  }
  return { body: Buffer.concat(chunks).subarray(0, CAP).toString("utf8"), bytes: n, truncated };
}

async function guardedFetch(url) {
  const t0 = performance.now(); let cur = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(cur, { redirect: "manual", signal: ctl.signal, headers: { "user-agent": UA, "accept": "text/html,application/xhtml+xml", "accept-language": "vi-VN,vi;q=0.9,en;q=0.8" } });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { cur = new URL(res.headers.get("location"), cur).href; clearTimeout(timer); continue; }
      const r = await readCapped(res); clearTimeout(timer);
      return { status: res.status, finalUrl: cur, hops: hop, ms: Math.round(performance.now() - t0), server: res.headers.get("server"), ...r };
    } catch (e) { clearTimeout(timer); return { status: 0, error: String(e.name === "AbortError" ? "timeout" : e.cause?.code ?? e.message), finalUrl: cur, ms: Math.round(performance.now() - t0) }; }
  }
  return { status: 0, error: "too_many_redirects", finalUrl: cur };
}

function jobPostingJsonLd(html) {
  const found = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(m[1].trim()); const all = [j, ...(Array.isArray(j) ? j : []), ...(j["@graph"] ?? [])].flat();
      for (const x of all) if (x && /JobPosting/.test(String(x["@type"]))) found.push({ title: x.title, org: x.hiringOrganization?.name, validThrough: x.validThrough ?? null });
    } catch {}
  }
  return found;
}

function visibleText(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function nextFlight(html) {
  const pick = k => html.match(new RegExp(`${k}\\\\":\\\\"([^\\\\"<]*)`))?.[1] ?? null;
  const f = { jobTitle: pick("jobTitle"), companyName: pick("companyName"), expiredOn: pick("expiredOn") };
  return f.jobTitle || f.companyName ? f : null;
}

function classify(r, html, text, ld) {
  if (r.status === 0) return r.error;
  if (/Just a moment|cf-chl|challenge-platform|cf_chl_opt/i.test(html)) return "cloudflare_challenge";
  if (/Log in or sign up to view|You must log in|login_form/i.test(html) && !ld.length && text.length < 3000) return "login_wall";
  if (r.status !== 200) return `http_${r.status}`;
  if (ld.length) return "ok_jsonld";
  if (text.length >= 1500) return "ok_text";
  return "empty_client_rendered";
}

const order = [];
const bySite = Object.groupBy(urls, u => u.site);
const sites = Object.keys(bySite);
for (let i = 0; order.length < urls.length; i++) for (const s of sites) if (bySite[s][i]) order.push(bySite[s][i]);

const results = [...prior];
for (const r of results) if (!("nextFlight" in r) || process.env.REFLIGHT) { const f = path.join(rawDir, `${r.id}.html`); r.nextFlight = fs.existsSync(f) ? nextFlight(fs.readFileSync(f, "utf8")) : null; }
for (const u of order) {
  const r = await guardedFetch(u.url);
  const html = r.body ?? "";
  const ld = jobPostingJsonLd(html); const text = visibleText(html);
  if (html) fs.writeFileSync(path.join(rawDir, `${u.id}.html`), html);
  const outcome = classify(r, html, text, ld);
  const row = { id: u.id, site: u.site, url: u.url, status: r.status, outcome, ok: outcome.startsWith("ok"), jsonld: ld[0] ?? null, nextFlight: nextFlight(html), textChars: text.length, bytes: r.bytes ?? 0, truncated: !!r.truncated, hops: r.hops ?? null, ms: r.ms, server: r.server ?? null, at: new Date().toISOString() };
  results.push(row); console.log(JSON.stringify(row));
  await new Promise(res => setTimeout(res, GAP_MS));
}

const summary = {};
for (const s of [...new Set(results.map(r => r.site))]) { const rs = results.filter(r => r.site === s); summary[s] = { tried: rs.length, ok: rs.filter(r => r.ok).length, jsonld: rs.filter(r => r.jsonld).length, outcomes: Object.fromEntries(Object.entries(Object.groupBy(rs, r => r.outcome)).map(([k, v]) => [k, v.length])) }; }
fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify({ limits: { TIMEOUT_MS, CAP, MAX_REDIRECTS, GAP_MS, UA }, summary, results }, null, 1));
console.log(JSON.stringify(summary, null, 1));
