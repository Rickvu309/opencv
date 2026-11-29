import fs from "node:fs";

export const MODELS = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" };
export const PRICES = {
  "claude-haiku-5-5": { in: 0.10, out: 0.50, cacheWrite: 0.125, cacheRead: 0.01 },
  "claude-sonnet-5-5": { in: 2.00, out: 10.00, cacheWrite: 2.50, cacheRead: 0.10 },
  "claude-opus-5-5": { in: 4.00, out: 20.00, cacheWrite: 5.00, cacheRead: 0.20 },
};
export const CAP_USD = 9.0;
export const LEDGERS = [new URL("./out/ledger.jsonl", import.meta.url), new URL("../g1f/out/ledger.jsonl", import.meta.url)];

export function costUsd(model, u) {
  const p = PRICES[model];
  return ((u.input_tokens ?? 0) * p.in + (u.output_tokens ?? 0) * p.out + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite + (u.cache_read_input_tokens ?? 0) * p.cacheRead) / 1e6;
}

export function spent() {
  let total = 0;
  for (const l of LEDGERS) {
    if (!fs.existsSync(l)) continue;
    for (const line of fs.readFileSync(l, "utf8").split("\n")) if (line) total += JSON.parse(line).costUsd;
  }
  return total;
}

export function record(ledgerUrl, row) {
  fs.mkdirSync(new URL(".", ledgerUrl), { recursive: true });
  fs.appendFileSync(ledgerUrl, JSON.stringify(row) + "\n");
}

export function guard(next = 0) {
  const s = spent();
  if (s + next > CAP_USD) throw new Error(`spend guard: ${s.toFixed(4)} USD spent, cap ${CAP_USD}`);
  return s;
}
