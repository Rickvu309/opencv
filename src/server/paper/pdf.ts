import { type Browser, type Page, chromium } from "playwright"

/**
 * Without this flag, Chromium in the Linux image hints glyph advances and breaks lines
 * differently from Firefox and WebKit on 5 of 30 G1c CVs, by more than one line.
 */
export const CHROMIUM_ARGS: readonly string[] = ["--font-render-hinting=none"]

/** The sheet as laid out, measured the way the editor's FitHint measures it. */
export type SheetLayout = {
  readonly contentPx: number
  readonly availablePx: number
  readonly linePx: number
  readonly widthPx: number
  readonly heightPx: number
  readonly padTopPx: number
  readonly padBottomPx: number
  readonly padXPx: number
}

export type Chromium = {
  measure(html: string): Promise<SheetLayout>
  pdf(html: string): Promise<{ bytes: Uint8Array; layout: SheetLayout }>
  /** Renders waiting for a free page. */
  readonly waiting: number
  close(): Promise<void>
}

/** Runs in the page. The content's bottom against the sheet's padding box, like fit-meter.tsx. */
function measureSheet(): SheetLayout {
  const sheet = document.querySelector<HTMLElement>(".paper-sheet")
  if (!sheet) throw new Error("no sheet")
  const style = getComputedStyle(sheet)
  const px = (value: string) => Number.parseFloat(value) || 0
  const padTopPx = px(style.paddingTop)
  const padBottomPx = px(style.paddingBottom)
  const heightPx = px(style.getPropertyValue("--paper-height"))
  const top = sheet.getBoundingClientRect().top + padTopPx
  const last = sheet.lastElementChild
  return {
    contentPx: last ? last.getBoundingClientRect().bottom - top : 0,
    availablePx: heightPx - padTopPx - padBottomPx,
    linePx: px(style.lineHeight),
    widthPx: px(style.width),
    heightPx,
    padTopPx,
    padBottomPx,
    padXPx: px(style.paddingLeft),
  }
}

/**
 * The page box is the sheet itself, so each PDF page holds exactly what the sheet's padding
 * box holds and the page count follows the verdict. Page 2 keeps the same margins.
 */
function pageCss(l: SheetLayout): string {
  return (
    `@page{size:${l.widthPx}px ${l.heightPx}px;margin:${l.padTopPx}px ${l.padXPx}px ${l.padBottomPx}px}` +
    `.paper-sheet{width:${l.widthPx - 2 * l.padXPx}px;height:auto;padding:0;overflow:visible}`
  )
}

/**
 * One Chromium process per replica with at most `size` pages open at once. Every render gets a
 * fresh page, loads the print HTML with `setContent`, and waits for its fonts.
 */
export function chromiumPool({ size = 2 }: { size?: number } = {}): Chromium {
  let browser: Promise<Browser> | null = null
  let free = size
  const queue: (() => void)[] = []
  let closed = false

  const launch = (): Promise<Browser> => {
    browser ??= chromium.launch({ args: [...CHROMIUM_ARGS] }).then((b) => {
      b.on("disconnected", () => {
        browser = null
      })
      return b
    })
    return browser
  }

  async function withPage<T>(html: string, use: (page: Page) => Promise<T>): Promise<T> {
    if (closed) throw new Error("chromium pool closed")
    if (free === 0) await new Promise<void>((resolve) => queue.push(resolve))
    else free -= 1
    try {
      const page = await (await launch()).newPage()
      try {
        await page.setContent(html, { waitUntil: "load" })
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        return await use(page)
      } finally {
        await page.close()
      }
    } finally {
      const next = queue.shift()
      if (next) next()
      else free += 1
    }
  }

  return {
    get waiting() {
      return queue.length
    },
    measure: (html) => withPage(html, (page) => page.evaluate(measureSheet)),
    pdf: (html) =>
      withPage(html, async (page) => {
        const layout = await page.evaluate(measureSheet)
        await page.addStyleTag({ content: pageCss(layout) })
        const bytes = await page.pdf({
          preferCSSPageSize: true,
          tagged: true,
          printBackground: true,
        })
        return { bytes, layout }
      }),
    async close() {
      closed = true
      const open = browser
      browser = null
      if (open) await (await open).close()
    },
  }
}
