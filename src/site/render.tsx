import { renderToString } from "react-dom/server"
import { PAGE_MODULES } from "./page-modules.ts"
import type { PublicPage } from "./pages.ts"

/** The page's markup, which the browser hydrates from `client.tsx`. */
export async function renderPage(page: PublicPage): Promise<string> {
  const Page = await PAGE_MODULES[page.kind].load()
  return renderToString(<Page slug={page.post?.slug} />)
}

export { APP_PREFIXES } from "../domain/routes.ts"
export { checkAssets, checkSite, pageText } from "./claims.ts"
export { PAGE_MODULES } from "./page-modules.ts"
export { htmlFile, NOT_FOUND_PAGE, PUBLIC_PAGES, SITE_NAME, SITE_ORIGIN } from "./pages.ts"
export { default as OG_IMAGE } from "./figures/apply-board-1440.webp"
