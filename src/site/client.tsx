import "./kept/site.css"
import { hydrateRoot } from "react-dom/client"
import { PAGE_MODULES } from "./page-modules.ts"
import type { PageKind } from "./pages.ts"

const root = document.getElementById("site")
const kind = root?.dataset.page as PageKind | undefined
const page = kind ? PAGE_MODULES[kind] : undefined

if (root && page) {
  const Page = await page.load()
  hydrateRoot(root, <Page slug={root.dataset.slug} />)
}
