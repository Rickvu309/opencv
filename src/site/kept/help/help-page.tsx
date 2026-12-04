import { ChevronDown } from "lucide-react"
import { useReducer } from "react"
import { cta } from "../../product.ts"
import { landingButton } from "../landing-button.ts"
import { LandingFooter } from "../landing-footer.tsx"
import { LandingNav } from "../landing-nav.tsx"
import {
  filterHelpTopics,
  HELP_EMPTY,
  HELP_HEADLINE,
  HELP_SEARCH_LABEL,
  HELP_STUCK_BODY,
  HELP_STUCK_LINK,
  HELP_STUCK_TITLE,
  HELP_SUBHEAD,
  HELP_TOPICS,
} from "./help-copy.ts"
import { HelpFigure } from "./help-figures.tsx"

export function HelpPage() {
  const [query, typed] = useReducer((_: string, value: string) => value, "")
  const topics = filterHelpTopics(HELP_TOPICS, query)

  return (
    <div className="landing-root">
      <LandingNav />
      <main className="landing-grid">
        <section className="landing-section landing-stack" aria-labelledby="help-title">
          <h1 id="help-title" className="landing-section-title">
            {HELP_HEADLINE}
          </h1>
          <p className="landing-section-body">{HELP_SUBHEAD}</p>
          <div role="search" className="help-search">
            <label className="site-field">
              <span className="site-field-label">{HELP_SEARCH_LABEL}</span>
              <input
                type="search"
                value={query}
                autoComplete="off"
                className="site-input"
                onChange={(event) => typed(event.target.value)}
              />
            </label>
          </div>
        </section>
        {topics.length === 0 ? (
          <p role="status" className="landing-section help-empty">
            {HELP_EMPTY}
          </p>
        ) : (
          <>
            <nav aria-label="Help topics" className="landing-section help-topics">
              {topics.map((topic) => (
                <article key={topic.id} className="help-topic">
                  <div className="help-figure-frame landing-gradient" data-soft>
                    <HelpFigure id={topic.id} />
                  </div>
                  <div className="help-topic-copy">
                    <p className="help-topic-title">
                      <a href={`#${topic.id}`} className="help-topic-link">
                        {topic.title}
                      </a>
                    </p>
                    <p className="help-topic-blurb">{topic.blurb}</p>
                  </div>
                </article>
              ))}
            </nav>
            {topics.map((topic) => (
              <section
                key={topic.id}
                id={topic.id}
                className="landing-section help-topic-section"
                aria-labelledby={`help-${topic.id}`}
              >
                <h2 id={`help-${topic.id}`} className="landing-section-heading">
                  {topic.title}
                </h2>
                <div className="help-faq">
                  {topic.questions.map((item) => (
                    <details key={item.id} className="help-question">
                      <summary>
                        <span>{item.question}</span>
                        <ChevronDown className="help-chevron" aria-hidden="true" />
                      </summary>
                      <div className="help-answer">
                        <p>{item.answer}</p>
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
        <section className="landing-section landing-stack" aria-labelledby="help-stuck">
          <h2 id="help-stuck" className="landing-section-title">
            {HELP_STUCK_TITLE}
          </h2>
          <p className="landing-section-body">{HELP_STUCK_BODY}</p>
          <a href={cta("log-in")} className={landingButton({ tone: "primary", size: "close" })}>
            {HELP_STUCK_LINK}
          </a>
        </section>
      </main>
      <LandingFooter />
    </div>
  )
}
