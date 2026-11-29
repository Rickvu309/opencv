import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import { serve } from "./serve.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "out/engines");
fs.mkdirSync(outDir, { recursive: true });
const srv = await serve(path.join(root, "dist"));

const RUNS = [
  ["chromium", chromium, ["--font-render-hinting=none"], "server launch args"],
  ["chromium-default-hinting", chromium, [], "default Linux font hinting"],
  ["firefox", firefox, [], "defaults"],
  ["webkit", webkit, [], "defaults"],
];

for (const [name, type, args, note] of RUNS) {
  const browser = await type.launch({ args });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(srv.url + "index.html?auto");
  await page.waitForFunction(() => window.__results, null, { timeout: 180_000 });
  const payload = await page.evaluate(() => window.__results);
  payload.label = `${name} ${browser.version()} (${note}) headless on Linux arm64 in the Playwright 1.65.1 Docker image (proxy, not a real device)`;
  payload.engine = { name, version: browser.version(), args, proxy: true };
  fs.writeFileSync(path.join(outDir, `${name}-linux-proxy.json`), JSON.stringify(payload, null, 1) + "\n");
  console.log(`measured ${name} ${browser.version()}: ${payload.results.length} CVs`);
  await browser.close();
}
srv.close();
