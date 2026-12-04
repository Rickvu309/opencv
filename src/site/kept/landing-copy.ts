import { STAGE, stage } from "../product.ts"

export const LANDING_HEADLINE_LINES = ["Get your butt", "in your dream seat."] as const

export const LANDING_SUBHEAD =
  "Tailor your CV for every job and track every application. Prep with Coach."

export const LANDING_STATEMENT_LEAD = "You’ve done more than your CV says."

export const LANDING_STATEMENT_BRAND = "opencv helps"

export const LANDING_STATEMENT_REST =
  "you show it: a CV and letter written for each role, a board for every application, and a coach that knows both."

export const LANDING_PRIMARY_LABEL = "Get started"

export const LANDING_LOGIN_LABEL = "Log in"

export const LANDING_MENU_LABEL = "Menu"

export const LANDING_CLOSE_MENU_LABEL = "Close menu"

export const LANDING_SAMPLE_LABEL = "See a sample"

export const LANDING_TITLE = "opencv. Get your butt in your dream seat."

export const LANDING_DESCRIPTION = `${LANDING_SUBHEAD} ${LANDING_STATEMENT_BRAND} ${LANDING_STATEMENT_REST}`

export type NavLink = { label: string; href: string }

export type LandingFigureId = "apply-board" | "paper" | "coach"

export const LANDING_FIGURE_LABELS: Record<LandingFigureId, string> = {
  "apply-board": `The Apply board with jobs in ${stage(STAGE.maybe)}, ${stage(STAGE.applied)} and ${stage(STAGE.interview)}, each showing its company, role and next date.`,
  paper:
    "The Paper editor with Linh Nguyen's Junior Marketing CV open, and Coach changing one word in the Experience section.",
  coach:
    "A Coach chat that tailored a CV for the Lumière marketing intern role, with three changes that still fit on one page.",
}

export type LandingBenefit = { title: string; body: string }

export const LANDING_BENEFITS = {
  cv: {
    title: "A CV for every job",
    body: "Write once in Paper, then tailor your CV and letter to each job with Coach.",
  },
  applications: {
    title: "Every application in one place",
    body: "Save jobs from a link or pasted text and see what to do next on one board.",
  },
  coach: {
    title: "A coach that does the work",
    body: "Ask Coach to tailor, prep or follow up. It reads your work first.",
  },
} as const satisfies Record<string, LandingBenefit>

export type LandingSectionHeader = {
  title: string
  body: string
  link: NavLink
}

export type LandingProduct = {
  id: "paper" | "apply" | "coach"
  title: string
  body: string
  figure: LandingFigureId
  link: NavLink
}

export const LANDING_PRODUCTS: readonly LandingProduct[] = [
  {
    id: "paper",
    title: "Paper",
    body: "Write your CV and letters in a clean editor. Coach tailors them to each job and keeps it to one page.",
    figure: "paper",
    link: { label: "Learn more about Paper", href: "/help#paper" },
  },
  {
    id: "apply",
    title: "Apply",
    body: `Save a job from a link, move it from ${stage(STAGE.maybe)} to ${stage(STAGE.offer)}, and see every interview and deadline.`,
    figure: "apply-board",
    link: { label: "Learn more about Apply", href: "/help#apply" },
  },
  {
    id: "coach",
    title: "Coach",
    body: "Ask in plain words. Coach reads your CV and the job, then does the work while you watch.",
    figure: "coach",
    link: { label: "Learn more about Coach", href: "/help#coach" },
  },
]

export type FooterColumn = { heading: string; links: readonly NavLink[] }

export const LANDING_NAV_LINKS: readonly NavLink[] = [
  { label: "Product", href: "/#product" },
  { label: "Pricing", href: "/pricing" },
  { label: "Blog", href: "/blog" },
  { label: "Help", href: "/help" },
]

export const LANDING_FOOTER: readonly FooterColumn[] = [
  {
    heading: "Product",
    links: [
      { label: "Paper", href: "/#paper" },
      { label: "Apply", href: "/#apply" },
      { label: "Coach", href: "/#coach" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Blog", href: "/blog" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { label: "Terms", href: "/terms" },
      { label: "Privacy", href: "/privacy" },
    ],
  },
]

export const LANDING_TAGLINE_LINES = ["Show your work.", "Get the job."] as const

export const LANDING_COPYRIGHT = "© 2026 opencv"
