import { LandingFooter } from "../landing-footer.tsx"
import { LandingNav } from "../landing-nav.tsx"
import type { LegalDoc } from "./legal.ts"

const effectiveFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
})

export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <div className="landing-root">
      <LandingNav />
      <main className="landing-grid">
        <article className="landing-inset legal-page" aria-labelledby="legal-title">
          <header className="legal-header">
            <h1 id="legal-title" className="landing-section-title">
              {doc.title}
            </h1>
            <p className="legal-effective">
              Effective{" "}
              <time dateTime={doc.effective}>
                {effectiveFormat.format(new Date(`${doc.effective}T00:00:00Z`))}
              </time>
            </p>
          </header>
          {doc.sections.map((section) => (
            <section key={section.heading} className="legal-section">
              <h2>{section.heading}</h2>
              {section.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </section>
          ))}
        </article>
      </main>
      <LandingFooter />
    </div>
  )
}
