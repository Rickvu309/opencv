import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { docxOf } from "../src/docx.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corpus = JSON.parse(fs.readFileSync(path.join(root, "corpus/corpus.json"), "utf8"));
const outDir = path.join(root, "out/docx");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
for (const cv of corpus) fs.writeFileSync(path.join(outDir, `${cv.id}.docx`), await docxOf(cv.doc));
console.log(`docx built: ${corpus.length} files in out/docx`);
