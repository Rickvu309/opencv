import { landingButton } from "./landing-button.ts"
import { LandingFooter } from "./landing-footer.tsx"
import { LandingNav } from "./landing-nav.tsx"

export function NotFoundPage() {
  return (
    <div className="landing-root">
      <LandingNav />
      <main className="landing-grid">
        <section
          aria-labelledby="not-found-title"
          className="landing-section landing-stack not-found"
        >
          <h1 id="not-found-title" className="landing-section-title">
            This page does not exist
          </h1>
          <p className="landing-section-body">The link may be old, or the address has a typo.</p>
          <a href="/" className={landingButton({ tone: "primary", size: "close" })}>
            Go to opencv.me
          </a>
        </section>
      </main>
      <LandingFooter />
    </div>
  )
}
