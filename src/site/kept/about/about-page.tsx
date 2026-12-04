import { ArrowRight } from "lucide-react"

import { LandingFooter } from "../landing-footer.tsx"
import { LandingNav } from "../landing-nav.tsx"
import { LandingClose } from "../landing-sections.tsx"
import {
  ABOUT_BELIEFS_TITLE,
  ABOUT_HEADLINE,
  ABOUT_HOW_TITLE,
  ABOUT_LEDE,
  ABOUT_PRINCIPLES,
  ABOUT_STORY,
  ABOUT_SURFACES,
} from "./about-copy.ts"
import { AboutFigure } from "./about-figures.tsx"

export function AboutPage() {
  return (
    <div className="landing-root">
      <LandingNav />
      <main className="landing-grid" aria-label="About">
        <section aria-labelledby="about-title" className="landing-section landing-stack about-open">
          <h1 id="about-title" className="landing-section-title">
            {ABOUT_HEADLINE}
          </h1>
          <p className="landing-section-body about-lede">{ABOUT_LEDE}</p>
        </section>
        <section aria-labelledby="about-why" className="landing-section landing-stack">
          <h2 id="about-why" className="landing-section-heading">
            {ABOUT_STORY.title}
          </h2>
          <div className="about-prose">
            {ABOUT_STORY.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </section>
        <section aria-labelledby="about-believe" className="landing-section landing-stack">
          <h2 id="about-believe" className="landing-section-heading">
            {ABOUT_BELIEFS_TITLE}
          </h2>
          <div className="about-principles">
            {ABOUT_PRINCIPLES.map((principle) => (
              <article key={principle.id} className="about-principle landing-gradient">
                <AboutFigure id={principle.id} label={principle.figure} />
                <h3>{principle.title}</h3>
                <p>{principle.line}</p>
              </article>
            ))}
          </div>
        </section>
        <section aria-labelledby="about-how" className="landing-section landing-stack">
          <h2 id="about-how" className="landing-section-heading">
            {ABOUT_HOW_TITLE}
          </h2>
          <ul className="about-rows">
            {ABOUT_SURFACES.map((surface) => (
              <li key={surface.id} className="about-row">
                <h3>
                  <a href={`/#${surface.hash}`} className="about-row-link">
                    {surface.title}
                  </a>
                </h3>
                <p>{surface.line}</p>
                <ArrowRight aria-hidden="true" />
              </li>
            ))}
          </ul>
        </section>
        <LandingClose />
      </main>
      <LandingFooter />
    </div>
  )
}
