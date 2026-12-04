import { LandingFooter } from "./landing-footer.tsx"
import { LandingHero } from "./landing-hero.tsx"
import { LandingNav } from "./landing-nav.tsx"
import { LandingProducts } from "./landing-products.tsx"
import { LandingBenefits, LandingClose, LandingStatement } from "./landing-sections.tsx"

export function LandingPage() {
  return (
    <div className="landing-root landing-home">
      <LandingNav />
      <main className="landing-grid">
        <LandingHero />
        <LandingStatement />
        <LandingBenefits />
        <LandingProducts />
        <LandingClose />
      </main>
      <LandingFooter />
    </div>
  )
}
