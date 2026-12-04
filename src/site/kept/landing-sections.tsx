import type { ComponentType } from "react"
import { cta } from "../product.ts"
import { ApplicationsArt } from "./figures/applications-art.tsx"
import { CoachArt } from "./figures/coach-art.tsx"
import { CvArt } from "./figures/cv-art.tsx"
import { landingButton } from "./landing-button.ts"
import {
  LANDING_BENEFITS,
  LANDING_PRIMARY_LABEL,
  LANDING_SAMPLE_LABEL,
  LANDING_STATEMENT_BRAND,
  LANDING_STATEMENT_LEAD,
  LANDING_STATEMENT_REST,
  type LandingBenefit,
} from "./landing-copy.ts"
import { OpenCvMark } from "./logo.tsx"
import { Reveal, RevealText } from "./reveal.tsx"

export function LandingStatement() {
  return (
    <section id="product" aria-labelledby="product-statement" className="landing-section">
      <p id="product-statement" className="landing-statement">
        <span className="site-strong">{LANDING_STATEMENT_LEAD}</span>{" "}
        <OpenCvMark className="landing-statement-mark" />{" "}
        <span className="landing-statement-rest">{LANDING_STATEMENT_BRAND}</span>{" "}
        <br className="landing-statement-break-when-lead-fits-one-line" />
        <span className="landing-statement-rest">{LANDING_STATEMENT_REST}</span>
      </p>
    </section>
  )
}

function BenefitCard({ benefit, art: Art }: { benefit: LandingBenefit; art: ComponentType }) {
  return (
    <article className="landing-benefit">
      <div className="landing-benefit-shot">
        <Art />
      </div>
      <div className="landing-benefit-copy">
        <h2>{benefit.title}</h2>
        <p>{benefit.body}</p>
      </div>
    </article>
  )
}

export function LandingBenefits() {
  return (
    <section id="benefits" aria-label="Benefits" className="landing-section landing-benefits">
      <div className="landing-benefit-row">
        <BenefitCard benefit={LANDING_BENEFITS.cv} art={CvArt} />
        <BenefitCard benefit={LANDING_BENEFITS.applications} art={ApplicationsArt} />
        <BenefitCard benefit={LANDING_BENEFITS.coach} art={CoachArt} />
      </div>
    </section>
  )
}

export function LandingClose() {
  return (
    <section
      id="close"
      aria-label="Get started"
      data-align="center"
      className="landing-section landing-stack"
    >
      <p className="landing-close">
        <RevealText text={"Be the obvious hire.\nStart today."} />
      </p>
      <Reveal className="landing-close-actions" delay={300}>
        <a href={cta("log-in")} className={landingButton({ tone: "primary", size: "close" })}>
          {LANDING_PRIMARY_LABEL}
        </a>
        <a href="/#paper" className={landingButton({ tone: "quiet", size: "close" })}>
          {LANDING_SAMPLE_LABEL}
        </a>
      </Reveal>
    </section>
  )
}
