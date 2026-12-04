import { STAGE_PATH } from "../../../product.ts"

export const post = {
  slug: "applying-is-b2b-sales",
  category: "Strategy",
  title: "Applying is B2B sales",
  dek: "A hiring manager is a buyer with a problem. Your application is the proposal. Write it for one buyer, not for everyone.",
  subtitle: "Stop asking for a job. Start selling a solution.",
  date: "2026-10-21",
  cover: "b2b-sales",
  body: [
    {
      kind: "p",
      text: "Most people apply like they're asking a favour. Send a CV, hope someone notices, wait.",
    },
    {
      kind: "p",
      text: "Hiring doesn't work that way. A team has a problem it can't solve with the people it has. The job post is a request for proposal. You are the vendor.",
    },
    { kind: "h2", text: "Know the buyer" },
    {
      kind: "p",
      text: "Good sellers research the account before they pitch. Read the job post twice. Find the one problem behind the list of requirements. Everything you send should answer it.",
    },
    { kind: "h2", text: "Lead with proof" },
    {
      kind: "p",
      text: 'Buyers trust case studies, not adjectives. "Grew followers by 38% in four months" beats "creative and driven." Scope, number, outcome. One line each.',
    },
    { kind: "h2", text: "Tailor the proposal" },
    {
      kind: "p",
      text: "No one sends the same deck to every client. Change the top third of your CV for each role: the summary, the first job, the first three lines. That is where decisions get made.",
    },
    { kind: "h2", text: "Follow up like it's a deal" },
    {
      kind: "p",
      text: "A pipeline without follow-ups is a wish list. Three days after you apply, send two lines: what you would fix first, and a link to work that proves it.",
    },
    { kind: "h2", text: "Run a pipeline" },
    {
      kind: "p",
      text: `Sellers know which deals are warm. You should too. ${STAGE_PATH}. Move each one forward or let it go.`,
    },
    {
      kind: "quote",
      text: "You're not asking to be picked. You're showing why you're the obvious choice.",
    },
  ],
} as const
