import { Check, FileText, Kanban, MessageCircle } from "lucide-react"
import { cta } from "../product.ts"
import { landingPlanButton } from "./landing-button.ts"
import { LandingFooter } from "./landing-footer.tsx"
import { LandingNav } from "./landing-nav.tsx"
import { LandingClose } from "./landing-sections.tsx"
import {
  COMPARE_LABEL,
  type CompareCell,
  type IncludedIconName,
  type PricingPlan,
  pricingContent,
} from "./pricing-content.ts"

const INCLUDED_ICON = {
  "file-text": FileText,
  kanban: Kanban,
  "message-circle": MessageCircle,
} as const satisfies Record<IncludedIconName, typeof Check>

function PlanCard({ plan }: { plan: PricingPlan }) {
  return (
    <article
      className={
        plan.surface === "mesh" ? "pricing-plan pricing-plan-pro" : "pricing-plan pricing-plan-free"
      }
    >
      <div className="pricing-plan-name">
        <h2>{plan.name}</h2>
        {plan.kicker ? <p className="pricing-kicker">{plan.kicker}</p> : null}
      </div>
      <p className="pricing-audience">{plan.audience}</p>
      <p className="pricing-price">
        <span className="pricing-price-amount">{plan.price}</span>
        <span className="pricing-price-period">{plan.period}</span>
      </p>
      <a href={cta(plan.cta.to)} className={`pricing-cta ${landingPlanButton(plan.tone)}`}>
        {plan.cta.label}
      </a>
      <p className="pricing-note">{plan.note}</p>
      <hr className="pricing-plan-rule" />
      {plan.lead ? <p className="pricing-lead">{plan.lead}</p> : null}
      <ul className="pricing-features">
        {plan.features.map((feature) => (
          <li key={feature}>
            <Check aria-hidden size={15} />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
    </article>
  )
}

function CompareValue({ cell }: { cell: CompareCell }) {
  if (cell.kind === "check") return <Check aria-label={COMPARE_LABEL.check} role="img" size={16} />
  if (cell.kind === "dash") {
    return (
      <span className="pricing-dash" role="img" aria-label={COMPARE_LABEL.dash}>
        {"–"}
      </span>
    )
  }
  return cell.value
}

export function PricingPage() {
  const { header, plans, included, compare, faq } = pricingContent
  return (
    <div className="pricing-page landing-root">
      <LandingNav />
      <main className="pricing-main">
        <header className="pricing-header">
          <div className="pricing-column pricing-header-copy">
            <h1 id="pricing-title">{header.title}</h1>
            <p>{header.subhead}</p>
          </div>
        </header>
        <section aria-label="Plans" className="pricing-plans">
          <div className="pricing-column pricing-plan-row">
            <PlanCard plan={plans.free} />
            <PlanCard plan={plans.pro} />
          </div>
        </section>
        <section aria-labelledby="included-title" className="pricing-block">
          <div className="pricing-column pricing-stack pricing-included">
            <h2 id="included-title" className="pricing-section-title">
              {included.title}
            </h2>
            <div className="pricing-included-grid">
              {included.items.map((item) => {
                const Icon = INCLUDED_ICON[item.icon]
                return (
                  <article key={item.title} className="pricing-included-item">
                    <span className="pricing-tile">
                      <Icon aria-hidden size={18} />
                    </span>
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                  </article>
                )
              })}
            </div>
          </div>
        </section>
        <section aria-labelledby="compare-title" className="pricing-block">
          <div className="pricing-column pricing-stack pricing-compare-copy">
            <h2 id="compare-title" className="pricing-section-title">
              {compare.title}
            </h2>
            <div className="pricing-compare-scroll">
              <table className="pricing-compare-table" aria-labelledby="compare-title">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">Feature</span>
                    </th>
                    {compare.columns.map((column) => (
                      <th key={column} scope="col" className="pricing-compare-value">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                {compare.blocks.map((block) => (
                  <tbody key={block.label}>
                    <tr className="pricing-compare-group">
                      <th scope="colgroup" colSpan={3}>
                        {block.label}
                      </th>
                    </tr>
                    {block.rows.map((row) => (
                      <tr key={row.feature} className="pricing-compare-row">
                        <th scope="row">{row.feature}</th>
                        <td>
                          <CompareValue cell={row.free} />
                        </td>
                        <td>
                          <CompareValue cell={row.pro} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          </div>
        </section>
        <section aria-labelledby="faq-title" className="pricing-block">
          <div className="pricing-column pricing-stack pricing-faq-copy">
            <h2 id="faq-title" className="pricing-section-title">
              {faq.title}
            </h2>
            <div className="pricing-faq">
              {faq.items.map((item) => (
                <article key={item.q}>
                  <h3>{item.q}</h3>
                  <p>{item.a}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <div className="pricing-prefooter">
          <LandingClose />
        </div>
      </main>
      <div className="pricing-footer">
        <LandingFooter />
      </div>
    </div>
  )
}
