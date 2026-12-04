import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react"
import type { Design, PaperKind } from "../../../../domain/paper/templates.ts"

const WIDTH = 794

/**
 * One A4 sheet, 794 by 1123 px with whole-pixel template CSS. Zoom scales it with a
 * transform, and the wrapper takes the scaled size so the page scrolls as it should.
 */
export function Sheet({
  kind,
  design,
  zoom,
  mount,
  children,
}: {
  kind: PaperKind
  design: Design
  zoom: number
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
  const scale = zoom / 100
  return (
    <div className="paper-zoom" style={{ width: WIDTH * scale, height: height * scale }}>
      <article
        ref={sheet}
        className="paper-sheet paper-editor"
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
