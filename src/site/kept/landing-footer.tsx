import { LANDING_COPYRIGHT, LANDING_FOOTER, LANDING_TAGLINE_LINES } from "./landing-copy.ts"
import { OpenCvLogo } from "./logo.tsx"

export function LandingFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-grid">
        <div className="landing-inset">
          <div className="landing-footer-columns">
            <div className="landing-footer-brand">
              <a href="/" className="landing-brand">
                <OpenCvLogo withWordmark />
              </a>
              <p>
                {LANDING_TAGLINE_LINES[0]} <br />
                {LANDING_TAGLINE_LINES[1]}
              </p>
            </div>
            {LANDING_FOOTER.map((column) => (
              <nav key={column.heading} aria-label={column.heading}>
                <p>{column.heading}</p>
                <ul>
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <a href={link.href} className="landing-link">
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
          <p className="landing-footer-bottom">{LANDING_COPYRIGHT}</p>
        </div>
      </div>
    </footer>
  )
}
