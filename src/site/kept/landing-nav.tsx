import { Menu, X } from "lucide-react"
import { useEffect, useReducer } from "react"
import { cta } from "../product.ts"
import { landingButton } from "./landing-button.ts"
import {
  LANDING_CLOSE_MENU_LABEL,
  LANDING_LOGIN_LABEL,
  LANDING_MENU_LABEL,
  LANDING_NAV_LINKS,
  LANDING_PRIMARY_LABEL,
} from "./landing-copy.ts"
import { OpenCvLogo } from "./logo.tsx"

const MENU_ID = "site-menu"

function NavLinks({ label, className }: { label: string; className: string }) {
  return (
    <nav aria-label={label} className={className}>
      {LANDING_NAV_LINKS.map((link) => (
        <a
          key={link.href}
          href={link.href}
          className="landing-link"
          // A hash link keeps the page, so the open menu would stay over it.
          onClick={() => document.getElementById(MENU_ID)?.hidePopover()}
        >
          {link.label}
        </a>
      ))}
    </nav>
  )
}

// A popover, so the phone menu opens before the script loads and with no script at all.
function LandingMenu() {
  return (
    <>
      <button
        type="button"
        popoverTarget={MENU_ID}
        aria-label={LANDING_MENU_LABEL}
        className="landing-menu-button site-icon-button"
      >
        <Menu aria-hidden="true" />
      </button>
      <div id={MENU_ID} popover="auto" className="site-sheet">
        <div className="site-sheet-head">
          <p className="site-sheet-title">{LANDING_MENU_LABEL}</p>
          <button
            type="button"
            popoverTarget={MENU_ID}
            popoverTargetAction="hide"
            aria-label={LANDING_CLOSE_MENU_LABEL}
            className="site-icon-button"
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <NavLinks label={LANDING_MENU_LABEL} className="landing-menu-links" />
      </div>
    </>
  )
}

export function LandingNav() {
  const [scrolled, scrollChanged] = useReducer((_: boolean, next: boolean) => next, false)

  useEffect(() => {
    const update = () => scrollChanged(window.scrollY > 8)
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [])

  return (
    <header data-scrolled={scrolled} className="landing-nav">
      <div className="landing-grid">
        <div className="landing-bar landing-inset">
          <a href="/" className="landing-brand">
            <OpenCvLogo withWordmark />
          </a>
          <NavLinks label="Primary" className="landing-nav-links" />
          <div className="landing-nav-actions">
            <a href={cta("log-in")} className="landing-link">
              {LANDING_LOGIN_LABEL}
            </a>
            <a href={cta("log-in")} className={landingButton({ tone: "primary", size: "nav" })}>
              {LANDING_PRIMARY_LABEL}
            </a>
            <LandingMenu />
          </div>
        </div>
      </div>
    </header>
  )
}
