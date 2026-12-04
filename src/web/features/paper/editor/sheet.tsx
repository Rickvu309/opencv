import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react"
import type { Design, PaperKind } from "../../../../domain/paper/templates.ts"

/** The A4 sheet's width in CSS px. */
export const SHEET_WIDTH = 794

/**
 * One A4 sheet, 794 by 1123 px with whole-pixel template CSS. Zoom scales it with a
 * transform, and the wrapper takes the scaled size so the page scrolls as it should.
 * `write` keeps the same editor but drops the page: write.css reflows the text to the screen.
 */
export function Sheet({
  kind,
  design,
  zoom,
  write = false,
  mount,
  children,
}: {
  kind: PaperKind
  design: Design
  zoom: number
  write?: boolean
  mount: RefObject<HTMLDivElement | null>
  children?: ReactNode
}) {
  const sheet = useRef<HTMLElement>(null)
  const [height, setHeight] = useState(1123)
  useLayoutEffect(() => {
    const el = sheet.current
    if (!el) return
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const scale = write ? 1 : zoom / 100
  return (
    <div
      className="paper-zoom"
      style={write ? undefined : { width: SHEET_WIDTH * scale, height: height * scale }}
    >
      <article
        ref={sheet}
        className={write ? "paper-sheet paper-editor paper-write" : "paper-sheet paper-editor"}
        lang="vi"
        data-kind={kind}
        data-template={design.template}
        data-font={design.font}
        data-density={design.density}
        data-margins={design.margins}
        data-size={String(design.size).replace(".", "-")}
        style={{ transform: scale === 1 ? undefined : `scale(${scale})` }}
      >
        <div ref={mount} className="contents" />
        {children}
      </article>
    </div>
  )
}
