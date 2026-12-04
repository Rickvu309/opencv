import { ArrowRight } from "lucide-react"
import { cta } from "../product.ts"
import type { LandingSectionHeader as Header } from "./landing-copy.ts"
import { RevealText } from "./reveal.tsx"

export function LandingSectionHeader({ id, title, body, link }: Header & { id: string }) {
  return (
    <header className="landing-header landing-inset">
      <h2 id={id} className="landing-section-title">
        <RevealText text={title} />
      </h2>
      <div className="landing-header-main">
        <p className="landing-section-body">
          <RevealText text={body} delay={120} stagger={20} />
        </p>
        <a href={cta(link.cta)} data-strong className="landing-link">
          {link.label}
          <ArrowRight aria-hidden="true" />
        </a>
      </div>
    </header>
  )
}
