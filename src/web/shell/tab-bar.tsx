import { t } from "@lingui/core/macro"
import { useRouterState } from "@tanstack/react-router"
import { FileText, type LucideIcon, MessageCircle, SquareKanban } from "lucide-react"
import { useSyncExternalStore } from "react"
import { cx } from "../ui/cx.ts"
import { HrefLink } from "./nav-item.tsx"
import { initials } from "./sidebar.tsx"
import { APP_TABS, type AppTab, TAB_ROOTS, readTabMemory, tabOf } from "./tabs.ts"

const ICONS: Record<Exclude<AppTab, "you">, LucideIcon> = {
  coach: MessageCircle,
  paper: FileText,
  apply: SquareKanban,
}

function tabLabel(tab: AppTab): string {
  switch (tab) {
    case "coach":
      return t`Coach`
    case "paper":
      return t`Paper`
    case "apply":
      return t`Apply`
    case "you":
      return t`You`
  }
}

const EDITABLE_INPUT =
  /^(?:text|search|email|url|tel|password|number|date|time|datetime-local|month|week)$/

/** A field the on-screen keyboard opens for. */
function opensKeyboard(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true
  return el instanceof HTMLInputElement && EDITABLE_INPUT.test(el.type)
}

function subscribeKeyboard(listener: () => void): () => void {
  document.addEventListener("focusin", listener)
  document.addEventListener("focusout", listener)
  window.visualViewport?.addEventListener("resize", listener)
  return () => {
    document.removeEventListener("focusin", listener)
    document.removeEventListener("focusout", listener)
    window.visualViewport?.removeEventListener("resize", listener)
  }
}

/** The tallest the visible area has been at this window width, so a keyboard shows as a drop. */
let tallest = { width: 0, height: 0 }
/** Shorter than any phone's URL bar change, taller than any keyboard is short. */
const KEYBOARD_MIN = 120

/**
 * A text field is focused and the visible area dropped: the keyboard is up, so the bar gives
 * the room back. Focus alone is not enough, since a field focused from code opens no keyboard
 * on iPhone. iPhone shrinks the visual viewport and Android resizes the layout
 * (`interactive-widget=resizes-content`); the tallest height seen catches both.
 */
function keyboardOpen(): boolean {
  const viewport = window.visualViewport
  if (!viewport) return false
  const height = viewport.height * viewport.scale
  if (window.innerWidth !== tallest.width) tallest = { width: window.innerWidth, height }
  else if (height > tallest.height) tallest = { ...tallest, height }
  return opensKeyboard(document.activeElement) && height < tallest.height - KEYBOARD_MIN
}

/**
 * The phone tab bar: Coach, Paper, Apply and You, each one tap away. A tab reopens where you
 * left it in this browser tab; tapping the tab you are on returns to its first page.
 */
export function TabBar({ name }: { name: string }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const hidden = useSyncExternalStore(subscribeKeyboard, keyboardOpen, () => false)
  if (hidden) return null
  const current = tabOf(pathname)
  const memory = readTabMemory()
  return (
    <nav
      aria-label={t`App`}
      className="grid shrink-0 grid-cols-4 border-t-[0.5px] border-line bg-panel/86 px-2 pt-1 pb-[calc(4px+env(safe-area-inset-bottom,0px))] backdrop-blur-xl backdrop-saturate-[1.8] [@media(prefers-reduced-transparency:reduce)]:bg-panel [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none"
    >
      {APP_TABS.map((tab) => {
        const active = tab === current
        const Icon = tab === "you" ? null : ICONS[tab]
        return (
          <HrefLink
            key={tab}
            href={active ? TAB_ROOTS[tab] : memory[tab]}
            aria-current={active ? "page" : undefined}
            className={cx(
              "group flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-10 text-11 font-medium text-ink-muted select-none [-webkit-touch-callout:none]",
              "transition-[color,scale] duration-(--duration-micro) ease-micro active:scale-[0.96] motion-reduce:active:scale-100",
              "aria-[current=page]:text-ink",
            )}
          >
            {Icon ? (
              <Icon size={22} strokeWidth={active ? 2 : 1.5} aria-hidden />
            ) : (
              <span
                aria-hidden
                className="inline-flex size-[22px] items-center justify-center rounded-full bg-selected text-[9px] font-semibold text-ink group-aria-[current=page]:bg-action group-aria-[current=page]:text-ink-on-dark"
              >
                {initials(name)}
              </span>
            )}
            {tabLabel(tab)}
          </HrefLink>
        )
      })}
    </nav>
  )
}
