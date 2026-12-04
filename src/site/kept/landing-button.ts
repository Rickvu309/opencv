// The old site built these from the app's Tailwind button. The site has its own CSS, so
// each tone and size is a class in site.css.
export function landingButton(options: { tone: "primary" | "quiet"; size: "nav" | "close" }) {
  return `site-button site-button-${options.tone} site-button-${options.size}`
}

export function landingPlanButton(tone: "neutral" | "white") {
  return `site-button site-button-plan site-button-${tone}`
}
