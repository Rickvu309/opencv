import { PLANS } from "../../product.ts"
import { CONTACT_EMAIL, type LegalDoc } from "./legal.ts"

export const TERMS: LegalDoc = {
  title: "Terms",
  description: "The rules for using opencv, the job-help app at opencv.me.",
  effective: "2026-12-03",
  sections: [
    {
      heading: "Who we are",
      paragraphs: [
        "opencv is a web app that helps students and new graduates in Vietnam get a job. It runs at opencv.me.",
        "In these terms, “we” means the team that runs opencv. “You” means the person using it.",
      ],
    },
    {
      heading: "Your account",
      paragraphs: [
        "You log in with an emailed code or with Google. Your first log-in creates your account.",
        "Keep access to your email safe. Anyone who can read it can log in as you.",
        "Give us a real email address that you control.",
      ],
    },
    {
      heading: "Your work stays yours",
      paragraphs: [
        "You own the CVs, letters, jobs and chats you add to opencv.",
        "You let us store and process them only to run opencv for you. That includes sending them to the services listed in our privacy policy.",
        "We do not use your work to train models.",
      ],
    },
    {
      heading: "Coach",
      paragraphs: [
        "Coach is software. It can be wrong. Read what it writes before you send it to anyone.",
        "You decide what goes in your applications. We do not send applications for you.",
        "Each plan includes a weekly Coach limit. When you reach it, Coach is back the next Monday at 7:00.",
      ],
    },
    {
      heading: "Plans",
      paragraphs: [
        `${PLANS.free.name} costs ${PLANS.free.price}. ${PLANS.pro.name} costs ${PLANS.pro.price} ${PLANS.pro.period}.`,
        "Pro is full right now. You can join the waitlist from Settings. Joining is free and does not commit you to pay.",
        "We will tell you the payment terms before we ever charge you.",
      ],
    },
    {
      heading: "Fair use",
      paragraphs: [
        "Do not use opencv to break the law, to harm other people, or to send spam.",
        "Do not try to break into opencv, overload it, or read other people's data.",
        "Do not add job details or documents you have no right to use.",
        "We may suspend an account that breaks these rules. We will tell you why by email.",
      ],
    },
    {
      heading: "Ending your account",
      paragraphs: [
        "You can export your data or delete your account at any time in Settings.",
        "When you delete your account, we delete your data as our privacy policy describes.",
      ],
    },
    {
      heading: "No guarantee",
      paragraphs: [
        "We work to keep opencv running and your data safe, but we cannot promise it will never fail.",
        "opencv helps you apply. It cannot promise you an interview or a job.",
        "As far as the law allows, we are not liable for lost jobs, lost income or indirect losses from using opencv.",
      ],
    },
    {
      heading: "Changes to these terms",
      paragraphs: [
        "We may update these terms. We change the date at the top, and we email you before a change that matters takes effect.",
      ],
    },
    {
      heading: "Law and contact",
      paragraphs: [
        "These terms follow the law of Vietnam.",
        `Questions about these terms go to ${CONTACT_EMAIL}.`,
      ],
    },
  ],
}
