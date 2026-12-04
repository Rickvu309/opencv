// Builds the site into dist/site: one HTML file per public page, 404.html, sitemap.xml and
// robots.txt. It fails the build on an unreviewed claim, a retired word, an empty legal page,
// or withheld Story text or an unlisted claim in any built file (see claims.ts). Run with
// `pnpm build:site`.
import { readdir, readFile, rm, writeFile, mkdir } from "node:fs/promises"
import { dirname, extname, join, relative } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { build } from "vite"

type PublicPage = import("./pages.ts").PublicPage
type Render = typeof import("./render.tsx")
type ManifestChunk = { file: string; css?: string[]; imports?: string[]; isEntry?: boolean }

const siteDir = fileURLToPath(new URL(".", import.meta.url))
const configFile = join(siteDir, "vite.site.config.ts")
const outDir = fileURLToPath(new URL("../../dist/site", import.meta.url))
const ssrDir = fileURLToPath(new URL("../../dist/.site-ssr", import.meta.url))

await build({ configFile, logLevel: "warn" })
await build({
  configFile,
  logLevel: "warn",
  build: {
    ssr: join(siteDir, "render.tsx"),
    outDir: ssrDir,
    emptyOutDir: true,
    manifest: false,
    rollupOptions: { input: join(siteDir, "render.tsx") },
  },
})

const render: Render = await import(pathToFileURL(join(ssrDir, "render.js")).href)
const manifest: Record<string, ManifestChunk> = JSON.parse(
  await readFile(join(outDir, ".vite/manifest.json"), "utf8"),
)
const entry = manifest["client.tsx"]
if (!entry) throw new Error("client.tsx is missing from the site manifest")
const css = entry.css ?? []
const stylesheet = await Promise.all(css.map((file) => readFile(join(outDir, file), "utf8")))
const fonts = [...new Set(stylesheet.join("").match(/\/_site\/inter-(400|500)-[\w-]+\.woff2/g))]

/** A chunk and everything it imports, so the page's code loads in one round trip. */
function chunkFiles(key: string, seen = new Set<string>()): string[] {
  const chunk = manifest[key]
  if (!chunk || seen.has(key)) return []
  seen.add(key)
  return [chunk.file, ...(chunk.imports ?? []).flatMap((k) => chunkFiles(k, seen))]
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

function jsonLd(page: PublicPage): object[] {
  const { SITE_NAME, SITE_ORIGIN } = render
  const organization = { "@type": "Organization", name: SITE_NAME, url: SITE_ORIGIN }
  const graph: object[] = []
  if (page.kind === "landing") {
    graph.push(organization, { "@type": "WebSite", name: SITE_NAME, url: SITE_ORIGIN })
  }
  if (page.post) {
    graph.push({
      "@type": "Article",
      headline: page.title.replace(/^opencv\. /, ""),
      description: page.description,
      datePublished: page.post.date,
      url: `${SITE_ORIGIN}${page.path}`,
      author: organization,
      publisher: organization,
    })
  }
  return graph
}

function documentFor(page: PublicPage, body: string): string {
  const { SITE_NAME, SITE_ORIGIN, OG_IMAGE, PAGE_MODULES } = render
  const indexable = page.kind !== "not-found"
  const url = `${SITE_ORIGIN}${page.path}`
  const image = `${SITE_ORIGIN}${OG_IMAGE}`
  const title = escapeHtml(page.title)
  const description = escapeHtml(page.description)
  const preload = chunkFiles(PAGE_MODULES[page.kind].file)
  const ld = jsonLd(page)
  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    indexable ? `<link rel="canonical" href="${url}">` : '<meta name="robots" content="noindex">',
    `<meta property="og:type" content="${page.post ? "article" : "website"}">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    indexable ? `<meta property="og:url" content="${url}">` : "",
    `<meta property="og:image" content="${image}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="twitter:image" content="${image}">`,
    ...css.map((file) => `<link rel="stylesheet" href="/${file}">`),
    ...fonts.map(
      (href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`,
    ),
    ...preload.map((file) => `<link rel="modulepreload" href="/${file}">`),
    `<script type="module" src="/${entry?.file}"></script>`,
    ld.length > 0
      ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": ld }).replace(/</g, "\\u003c")}</script>`
      : "",
  ].filter(Boolean)
  const slug = page.post ? ` data-slug="${escapeHtml(page.post.slug)}"` : ""
  return `<!doctype html>\n<html lang="en">\n<head>\n${head.join("\n")}\n</head>\n<body><div id="site" class="site" data-page="${page.kind}"${slug}>${body}</div></body>\n</html>\n`
}

async function write(file: string, content: string) {
  const path = join(outDir, file)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
}

const built: { path: string; text: string }[] = []
const inlineStyles: string[] = []
for (const page of [...render.PUBLIC_PAGES, render.NOT_FOUND_PAGE]) {
  const html = documentFor(page, await render.renderPage(page))
  await write(page.kind === "not-found" ? "404.html" : render.htmlFile(page.path), html)
  built.push({ path: page.path, text: render.pageText(html) })
  // The CSP has no `unsafe-inline`, so a `style` attribute would be dropped by the browser.
  if (/\sstyle="/.test(html)) inlineStyles.push(`inline style attribute on ${page.path}`)
}

await write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${render.PUBLIC_PAGES.map(
    (p) =>
      `  <url><loc>${render.SITE_ORIGIN}${p.path}</loc>${p.post ? `<lastmod>${p.post.date}</lastmod>` : ""}</url>`,
  ).join("\n")}\n</urlset>\n`,
)
await write(
  "robots.txt",
  [
    "User-agent: *",
    "Disallow: /api/",
    ...render.APP_PREFIXES.map((prefix) => `Disallow: ${prefix}`),
    "",
    `Sitemap: ${render.SITE_ORIGIN}/sitemap.xml`,
    "",
  ].join("\n"),
)
await rm(ssrDir, { recursive: true, force: true })

/** Every text file in dist/site, the JS chunks and the Vite manifest included. */
const TEXT_FILES = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".xml",
  ".txt",
  ".svg",
  ".map",
])
const assets: { path: string; text: string }[] = []
for (const entry of await readdir(outDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !TEXT_FILES.has(extname(entry.name))) continue
  const file = join(entry.parentPath, entry.name)
  assets.push({ path: relative(outDir, file), text: await readFile(file, "utf8") })
}

const errors = [...render.checkSite(built), ...render.checkAssets(assets), ...inlineStyles]
if (errors.length > 0) {
  console.error(`site: ${errors.length} problem(s) block the build`)
  for (const error of errors) console.error(`  ${error}`)
  process.exit(1)
}
console.log(
  `site: ${built.length} pages, sitemap.xml and robots.txt in dist/site, ${assets.length} files checked`,
)
