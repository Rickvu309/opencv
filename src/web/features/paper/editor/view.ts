import { useState, useSyncExternalStore } from "react"
import { SHEET_WIDTH } from "./sheet.tsx"

/**
 * How a phone shows the Paper. Write reflows the same editor to the screen at 16 px; Page shows
 * the A4 sheet fitted to the width. Desktop always shows the page.
 */
export type PaperView = "write" | "page"

const VIEW_KEY = "opencv.paperView"

/** The stored choice, or Write: a phone opens a Paper ready to type in. */
export function parsePaperView(stored: string | null): PaperView {
  return stored === "page" ? "page" : "write"
}

function readView(): PaperView {
  try {
    return parsePaperView(localStorage.getItem(VIEW_KEY))
  } catch {
    return "write"
  }
}

/** The phone's view, remembered per browser. */
export function usePaperView(): [PaperView, (view: PaperView) => void] {
  const [view, setView] = useState(readView)
  return [
    view,
    (next) => {
      setView(next)
      try {
        localStorage.setItem(VIEW_KEY, next)
      } catch {
        // The view is a convenience; without storage the next Paper opens in Write.
      }
    },
  ]
}

/** Space each side of the fitted page, as the phone's other screens keep. */
export const PHONE_GUTTER = 16

/** The zoom, in whole percent, at which the A4 sheet fills the width between the gutters. */
export function fitZoom(viewportWidth: number, gutter = PHONE_GUTTER): number {
  return Math.max(1, Math.floor(((viewportWidth - 2 * gutter) / SHEET_WIDTH) * 100))
}

function subscribeResize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange)
  return () => window.removeEventListener("resize", onChange)
}

/** The Page view's zoom, kept current as the phone rotates. */
export function useFitZoom(): number {
  return useSyncExternalStore(
    subscribeResize,
    () => fitZoom(window.innerWidth),
    () => 100,
  )
}

type Viewport = { readonly height: number; readonly offsetTop: number; readonly scale: number }

/**
 * How much of the layout's bottom the on-screen keyboard covers. Android resizes the layout
 * (`interactive-widget=resizes-content`), so it covers nothing there; iPhone only shrinks the
 * visual viewport. A pinch-zoom shrinks it too, so a zoomed page reports none.
 */
export function keyboardInset(innerHeight: number, viewport: Viewport): number {
  if (Math.abs(viewport.scale - 1) > 0.01) return 0
  return Math.max(0, Math.round(innerHeight - viewport.height - viewport.offsetTop))
}

function subscribeViewport(onChange: () => void): () => void {
  const viewport = window.visualViewport
  viewport?.addEventListener("resize", onChange)
  viewport?.addEventListener("scroll", onChange)
  return () => {
    viewport?.removeEventListener("resize", onChange)
    viewport?.removeEventListener("scroll", onChange)
  }
}

/** The keyboard's cover in px, so the phone toolbar can ride above it. */
export function useKeyboardInset(): number {
  return useSyncExternalStore(
    subscribeViewport,
    () => (window.visualViewport ? keyboardInset(window.innerHeight, window.visualViewport) : 0),
    () => 0,
  )
}
