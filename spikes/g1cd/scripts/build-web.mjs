import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, "fonts"), { recursive: true });

for (const f of ["print-html.js", "measure.js", "template.css", "fonts.css"]) fs.copyFileSync(path.join(root, "src", f), path.join(dist, f));
for (const f of fs.readdirSync(path.join(root, "src/fonts"))) fs.copyFileSync(path.join(root, "src/fonts", f), path.join(dist, "fonts", f));
for (const f of ["index.html", "app.js"]) fs.copyFileSync(path.join(root, "web", f), path.join(dist, f));
const corpus = fs.readFileSync(path.join(root, "corpus/corpus.json"));
fs.writeFileSync(path.join(dist, "corpus.json"), corpus);
fs.writeFileSync(path.join(dist, "build.json"), JSON.stringify({ corpusSha256: crypto.createHash("sha256").update(corpus).digest("hex") }) + "\n");
fs.writeFileSync(path.join(dist, ".nojekyll"), "");
console.log("dist built:", fs.readdirSync(dist).join(" "));
