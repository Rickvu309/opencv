import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "src/fonts");
fs.mkdirSync(outDir, { recursive: true });

const families = [
  { pkg: "inter", name: "Inter" },
  { pkg: "be-vietnam-pro", name: "Be Vietnam Pro" },
];
const subsets = ["latin", "latin-ext", "vietnamese"];
const weights = [400, 600, 700];

let css = "";
for (const f of families) {
  for (const w of weights) {
    const src = fs.readFileSync(path.join(root, `node_modules/@fontsource/${f.pkg}/${w}.css`), "utf8");
    for (const subset of subsets) {
      const file = `${f.pkg}-${subset}-${w}-normal.woff2`;
      fs.copyFileSync(path.join(root, `node_modules/@fontsource/${f.pkg}/files/${file}`), path.join(outDir, file));
      const block = src.split("/* ").find((b) => b.startsWith(`${f.pkg}-${subset}-${w}-normal */`));
      const range = block.match(/unicode-range:\s*([^;]+);/)[1];
      css +=
        `@font-face{font-family:"${f.name}";font-style:normal;font-weight:${w};font-display:block;` +
        `src:url(fonts/${file}) format("woff2");unicode-range:${range}}\n`;
    }
  }
}
fs.writeFileSync(path.join(root, "src/fonts.css"), css);
console.log(`fonts.css: ${css.split("\n").length - 1} faces, ${fs.readdirSync(outDir).length} woff2 files`);
