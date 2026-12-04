import { PLANS, QUIET_DAYS, STAGE_LIST, STAGE, stage } from "../../product.ts"

export const HELP_TITLE = "opencv. Help"

export const HELP_HEADLINE = "Help"

export const HELP_SUBHEAD = "Answers to common questions about opencv."

export const HELP_DESCRIPTION =
  "Answers to common questions about opencv. Log in with an email code, then use Paper, Apply and Coach."

export const HELP_SEARCH_LABEL = "Search help"

export const HELP_EMPTY = "No answers match"

export const HELP_STUCK_TITLE = "Still stuck?"

export const HELP_STUCK_BODY = "Log in and ask Coach."

export const HELP_STUCK_LINK = "Log in"

export type HelpTopicId = "getting-started" | "paper" | "apply" | "coach" | "plans" | "account"

export type HelpQuestion = {
  id: string
  question: string
  answer: string
}

export type HelpTopic = {
  id: HelpTopicId
  title: string
  blurb: string
  questions: readonly HelpQuestion[]
}

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: "getting-started",
    title: "Getting started",
    blurb: "Log in with an email code or Google.",
    questions: [
      {
        id: "getting-started-log-in",
        question: "How do I log in?",
        answer:
          "Enter your email and we send a 6-digit code. There is no password. You can also continue with Google.",
      },
      {
        id: "getting-started-account",
        question: "Do I need an account first?",
        answer: "No. Your first log-in creates your account.",
      },
      {
        id: "getting-started-start",
        question: "Where do I land after logging in?",
        answer:
          "On the start page you picked in Settings: Coach, Paper or Apply. Apply is the default.",
      },
    ],
  },
  {
    id: "paper",
    title: "Paper",
    blurb: "CVs, letters and imported files.",
    questions: [
      {
        id: "paper-holds",
        question: "What does Paper hold?",
        answer: "Your CVs and cover letters, including ones you import from PDF or Word.",
      },
      {
        id: "paper-fit",
        question: "Will my CV fit on one page?",
        answer:
          "Paper shows whether it fits as you type, and Fit to one page tightens the spacing for you.",
      },
      {
        id: "paper-export",
        question: "Can I download my CV?",
        answer: "Yes. Export it as a PDF or a Word file.",
      },
    ],
  },
  {
    id: "apply",
    title: "Apply",
    blurb: `A board from ${stage(STAGE.maybe)} to ${stage(STAGE.offer)}.`,
    questions: [
      {
        id: "apply-track",
        question: "What does Apply track?",
        answer: "Every job you want, on one board.",
      },
      {
        id: "apply-stages",
        question: "What stages can a job be in?",
        answer: `${STAGE_LIST}.`,
      },
      {
        id: "apply-add",
        question: "How do I add a job?",
        answer:
          "Paste a link and opencv reads the job post to fill the form. If it cannot read the page, paste the job text.",
      },
      {
        id: "apply-quiet",
        question: "What happens to a job I stop working on?",
        answer: `A ${stage(STAGE.maybe)} or ${stage(STAGE.applied)} job with no activity for ${QUIET_DAYS} days moves to ${stage(STAGE.not_now)} on its own.`,
      },
      {
        id: "apply-search",
        question: "Does opencv search for jobs?",
        answer: "No. You bring jobs in.",
      },
    ],
  },
  {
    id: "coach",
    title: "Coach",
    blurb: "Tailor, prep and follow up.",
    questions: [
      {
        id: "coach-where",
        question: "Where is Coach?",
        answer: "On its own page, and in a panel you can open over any page.",
      },
      {
        id: "coach-changes",
        question: "Does Coach change my CV without asking?",
        answer: "Coach shows each change it makes, and Undo is always one click away.",
      },
      {
        id: "coach-limit",
        question: "How much can I use Coach?",
        answer:
          "Each plan includes a weekly limit, shown in Settings as the percent used. It resets Monday at 7:00.",
      },
    ],
  },
  {
    id: "plans",
    title: "Plans",
    blurb: `${PLANS.free.name} is ${PLANS.free.price}. ${PLANS.pro.name} is ${PLANS.pro.price} ${PLANS.pro.period}.`,
    questions: [
      {
        id: "plans-cost",
        question: "What does opencv cost?",
        answer: `${PLANS.free.name} is ${PLANS.free.price} ${PLANS.free.period}. ${PLANS.pro.name} is ${PLANS.pro.price} ${PLANS.pro.period}.`,
      },
      {
        id: "plans-pro",
        question: "What does Pro add?",
        answer: "A higher weekly Coach limit.",
      },
      {
        id: "plans-upgrade",
        question: "How do I get Pro?",
        answer:
          "Pro is full right now. Join the waitlist from Settings, and we email you when a spot opens.",
      },
    ],
  },
  {
    id: "account",
    title: "Account and privacy",
    blurb: "Your email, your data, logging out.",
    questions: [
      {
        id: "account-export",
        question: "Can I take my data with me?",
        answer: "Yes. Export your data from Settings.",
      },
      {
        id: "account-delete",
        question: "How do I delete my account?",
        answer: "From Settings. We delete your data and email you to confirm.",
      },
      {
        id: "account-privacy",
        question: "Where can I read how my data is used?",
        answer: "In the privacy policy at opencv.me/privacy.",
      },
    ],
  },
]

export function filterHelpTopics(
  topics: readonly HelpTopic[],
  query: string,
): readonly HelpTopic[] {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return topics
  const matched: HelpTopic[] = []
  for (const topic of topics) {
    const label = `${topic.title} ${topic.blurb}`.toLowerCase()
    if (label.includes(needle)) {
      matched.push(topic)
      continue
    }
    const questions = topic.questions.filter((item) =>
      `${item.question} ${item.answer}`.toLowerCase().includes(needle),
    )
    if (questions.length > 0) matched.push({ ...topic, questions })
  }
  return matched
}
