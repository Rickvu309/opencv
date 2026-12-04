import { CONTACT_EMAIL, type LegalDoc } from "./legal.ts"

export const PRIVACY: LegalDoc = {
  title: "Privacy",
  description: "What opencv collects, why, who helps us run it, and your rights over your data.",
  effective: "2026-12-03",
  sections: [
    {
      heading: "Who we are",
      paragraphs: [
        "opencv is a web app that helps students and new graduates in Vietnam get a job. It runs at opencv.me.",
        `We decide how your personal data is used in opencv. You can reach us at ${CONTACT_EMAIL}.`,
      ],
    },
    {
      heading: "What we collect",
      paragraphs: [
        "Account: your email, your name, your time zone, your start page and your settings. If you log in with Google, we get your Google email and name.",
        "Papers: the CVs and letters you write or import, and the files you upload.",
        "Jobs: the jobs you add, the links and job text you paste, and your steps, interviews and notes.",
        "Coach chats: what you ask Coach, what it answers, and the changes it makes.",
        "Usage: how much Coach work you use each week, so we can apply your plan's weekly limit.",
      ],
    },
    {
      heading: "Why we use it",
      paragraphs: [
        "To run opencv for you: show your work, save your changes and let Coach help.",
        "To log you in and keep your account safe.",
        "To fix errors and understand which parts of opencv people use, so we can improve it.",
        "We do not sell your data. We do not use your work to train models.",
      ],
    },
    {
      heading: "Who helps us run opencv",
      paragraphs: [
        "Coach runs on Anthropic's Claude API. When you use Coach, or paste a job for us to read, we send the text it needs to Anthropic.",
        "Files you upload and the PDFs you export are stored in Cloudflare R2.",
        "Our servers run on Railway in Singapore, our database is Neon Postgres in Singapore, and Cloudflare carries traffic to opencv.me.",
        "We send log-in codes and account emails through Resend.",
        "Sentry receives error reports, PostHog in the EU receives product analytics, and Langfuse receives Coach traces, so we can fix problems.",
        "Each of these services handles your data only to provide its service to us. Some of them process it outside Vietnam.",
      ],
    },
    {
      heading: "Cookies and analytics",
      paragraphs: [
        "We use cookies only to keep you logged in. You cannot use the app without them.",
        "Inside the app, we use PostHog analytics to see which features people use. The public site has no analytics.",
      ],
    },
    {
      heading: "How long we keep it",
      paragraphs: [
        "We keep your data while you have an account.",
        "When you delete a job or a paper, we keep it for 30 days so you can restore it, then delete it for good.",
        "When you delete your account, we delete your data and your files, ask our analytics and tracing services to delete your records, and email you to confirm.",
      ],
    },
    {
      heading: "Your rights",
      paragraphs: [
        "Vietnam's Law on Personal Data Protection (Law No. 91/2025/QH15) and its decrees protect your personal data.",
        "You have the right to know how we use your data, to see it and get a copy, to correct it, and to have it deleted.",
        "You can withdraw your consent, ask us to limit how we use your data, or object to a use.",
        "You can complain to the authorities in Vietnam if you think we misuse your data.",
        `Export your data and delete your account in Settings. For anything else, email ${CONTACT_EMAIL} and we will reply.`,
      ],
    },
    {
      heading: "Changes to this policy",
      paragraphs: [
        "We may update this policy. We change the date at the top, and we email you before a change that matters takes effect.",
      ],
    },
  ],
}
