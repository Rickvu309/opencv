import { createHash } from "node:crypto"
import { STORIES } from "./kept/stories.ts"

/**
 * Every factual claim the site makes, with a verdict.
 * - `keep` and `rewrite`: the text must appear on its page as written here.
 * - `remove`: a claim the old site made that is false or unbacked. It must appear nowhere.
 * - `unreviewed`: the build fails until someone decides.
 * Stage names, plan names and prices are not listed: copy reads them from `product.ts`.
 */
export type Verdict = "keep" | "rewrite" | "remove" | "unreviewed"

export type Claim = { page: string; text: string; verdict: Verdict; why: string }

const ARCH = "02-architecture.md"
const STACK = "01-tech-stack.md"

export const CLAIMS: readonly Claim[] = [
  // Landing
  {
    page: "/",
    verdict: "keep",
    text: "Tailor your CV for every job and track every application. Prep with Coach.",
    why: "Paper, Apply and Coach are the three sections.",
  },
  {
    page: "/",
    verdict: "rewrite",
    text: "Write once in Paper, then tailor your CV and letter to each job with Coach.",
    why: 'Was "in a minute", which nobody measured.',
  },
  {
    page: "/",
    verdict: "rewrite",
    text: "Save jobs from a link or pasted text and see what to do next on one board.",
    why: 'Was "any link". TopCV and ITviec block the fetch, so pasted text is a primary path (job capture).',
  },
  {
    page: "/",
    verdict: "keep",
    text: "Ask Coach to tailor, prep or follow up. It reads your work first.",
    why: "Coach tools read the CV and the job before changing anything (Coach tools).",
  },
  {
    page: "/",
    verdict: "keep",
    text: "Coach tailors them to each job and keeps it to one page.",
    why: "Tailoring policy and check_fit in the architecture.",
  },
  {
    page: "/",
    verdict: "rewrite",
    text: "and see every interview and deadline.",
    why: 'Was "never miss an interview or a deadline", a promise with no reminder feature behind it.',
  },
  {
    page: "/",
    verdict: "keep",
    text: "Coach reads your CV and the job, then does the work while you watch.",
    why: "Run steps stream to the chat (Coach events).",
  },
  {
    page: "/",
    verdict: "remove",
    text: "People using opencv have interviewed at",
    why: "The logo strip claimed Stripe, Figma and others with no record, using their trademarks.",
  },
  {
    page: "/",
    verdict: "remove",
    text: "Bring in your mail, calendar, files and profiles.",
    why: "No integrations ship in v1.",
  },
  // Pricing
  {
    page: "/pricing",
    verdict: "rewrite",
    text: "A weekly Coach limit",
    why: 'Was "Limited Coach chats". The limit is weekly (weekly limit).',
  },
  {
    page: "/pricing",
    verdict: "rewrite",
    text: "A higher weekly Coach limit",
    why: 'Was "Unlimited Coach chats". Pro has a limit too; the numbers come from gate G3.',
  },
  {
    page: "/pricing",
    verdict: "keep",
    text: "No credit card required",
    why: "v1 has no billing code (01-tech-stack, payments).",
  },
  {
    page: "/pricing",
    verdict: "keep",
    text: "Pro is full right now",
    why: "v1 ships the waitlist only (W6.7 to W6.9).",
  },
  {
    page: "/pricing",
    verdict: "rewrite",
    text: "Every job on one board in Apply",
    why: 'Was "Board, list and calendar". Only the board is drawn.',
  },
  {
    page: "/pricing",
    verdict: "keep",
    text: "Export to PDF and DOCX",
    why: `PDF and DOCX export (${ARCH}, fit, export and import).`,
  },
  {
    page: "/pricing",
    verdict: "keep",
    text: "Steps and interviews on each job",
    why: "W5 job page.",
  },
  {
    page: "/pricing",
    verdict: "keep",
    text: "Coach is back Monday at 7:00, when your weekly limit resets.",
    why: "Weekly limit rule in the architecture.",
  },
  {
    page: "/pricing",
    verdict: "keep",
    text: "and we email you when a spot opens.",
    why: "OC-16 waitlist sends email. The operator must email people when Pro opens.",
  },
  {
    page: "/pricing",
    verdict: "keep",
    text: "Your CVs, jobs and chats are never used to train models.",
    why: "opencv trains no models, and Anthropic's commercial API terms do not train on API inputs.",
  },
  {
    page: "/pricing",
    verdict: "remove",
    text: "Unlimited Coach chats",
    why: "Every plan has a weekly limit.",
  },
  {
    page: "/pricing",
    verdict: "remove",
    text: "Stronger Coach model",
    why: "No per-plan model split is decided.",
  },
  {
    page: "/pricing",
    verdict: "remove",
    text: "Priority support",
    why: "No support process backs it.",
  },
  {
    page: "/pricing",
    verdict: "remove",
    text: "Board, list and calendar",
    why: "Only the board ships.",
  },
  {
    page: "/pricing",
    verdict: "remove",
    text: "Gmail, Calendar, Drive and more.",
    why: "No integrations ship in v1.",
  },
  {
    page: "/pricing",
    verdict: "remove",
    text: "Pro stays on until the end of your billing month.",
    why: "No billing in v1.",
  },
  {
    page: "/pricing",
    verdict: "remove",
    text: "Instructions and memory",
    why: "Not in the v1 Coach.",
  },
  // About
  {
    page: "/about",
    verdict: "keep",
    text: "A career coach inside a working product, for students and new graduates in Vietnam.",
    why: "Matches GLOSSARY.md's product line.",
  },
  {
    page: "/about",
    verdict: "rewrite",
    text: "Coach does the work while you watch, and Undo is always one click away.",
    why: 'Was "nothing is sent without your click". Coach edits Papers directly, with Undo (tailoring policy).',
  },
  {
    page: "/about",
    verdict: "keep",
    text: "Export your data, or delete the account, in Settings.",
    why: "OC-16 ships export and delete.",
  },
  {
    page: "/about",
    verdict: "remove",
    text: "Two new ways to show your work.",
    why: "Meant Proof and Pitch, which are retired.",
  },
  // Help
  {
    page: "/help",
    verdict: "rewrite",
    text: "Enter your email and we send a 6-digit code. There is no password. You can also continue with Google.",
    why: "Google ships for real (01-tech-stack, Better Auth).",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "No. Your first log-in creates your account.",
    why: "emailOTP creates the account on first log-in.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "On the start page you picked in Settings: Coach, Paper or Apply. Apply is the default.",
    why: "DEFAULT_START_PAGE in domain/routes.ts.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "Your CVs and cover letters, including ones you import from PDF or Word.",
    why: "unpdf and mammoth import (fit, export and import).",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "Paper shows whether it fits as you type, and Fit to one page tightens the spacing for you.",
    why: "FitHint and Fit to one page.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "Yes. Export it as a PDF or a Word file.",
    why: "PDF and DOCX export.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "Paste a link and opencv reads the job post to fill the form. If it cannot read the page, paste the job text.",
    why: "Job capture.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "days moves to Not now on its own.",
    why: "Quiet sweep after 30 days (GLOSSARY.md, Quiet).",
  },
  { page: "/help", verdict: "keep", text: "No. You bring jobs in.", why: "No job search in v1." },
  {
    page: "/help",
    verdict: "keep",
    text: "On its own page, and in a panel you can open over any page.",
    why: "W2.7 floating Coach panel.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "Coach shows each change it makes, and Undo is always one click away.",
    why: "Tailoring policy.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "Each plan includes a weekly limit, shown in Settings as the percent used. It resets Monday at 7:00.",
    why: "Weekly limit, W6.2.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "Pro is full right now. Join the waitlist from Settings, and we email you when a spot opens.",
    why: "OC-16 waitlist.",
  },
  {
    page: "/help",
    verdict: "keep",
    text: "From Settings. We delete your data and email you to confirm.",
    why: `Deletion in ${ARCH}, cross-cutting.`,
  },
  {
    page: "/help",
    verdict: "remove",
    text: "Light and Max need Pro.",
    why: "Plans are Free and Pro only.",
  },
  {
    page: "/help",
    verdict: "remove",
    text: "the default is 20 turns a day",
    why: "There are no daily caps.",
  },
  {
    page: "/help",
    verdict: "remove",
    text: "Coach uses a free model",
    why: "No per-plan model split is decided.",
  },
  {
    page: "/help",
    verdict: "remove",
    text: "Pro is granted by hand.",
    why: "Pro goes through the waitlist.",
  },
  {
    page: "/help",
    verdict: "remove",
    text: "The product stays in English.",
    why: "OC-17 ships Vietnamese.",
  },
  // Blog
  {
    page: "/blog/stop-mass-applying",
    verdict: "rewrite",
    text: "When a job goes quiet for 30 days, opencv moves it to Not now for you.",
    why: 'Was "two weeks, move it to Closed". The quiet sweep moves it to Not now after 30 days.',
  },
  // Terms
  {
    page: "/terms",
    verdict: "keep",
    text: "We do not send applications for you.",
    why: "No Coach tool sends mail or applications (Coach tools).",
  },
  {
    page: "/terms",
    verdict: "keep",
    text: "Joining is free and does not commit you to pay.",
    why: "The waitlist is a row, with no billing.",
  },
  {
    page: "/terms",
    verdict: "keep",
    text: "When you reach it, Coach is back the next Monday at 7:00.",
    why: "Weekly limit rule.",
  },
  {
    page: "/terms",
    verdict: "keep",
    text: "We do not use your work to train models.",
    why: "Same as the pricing answer.",
  },
  {
    page: "/terms",
    verdict: "keep",
    text: "These terms follow the law of Vietnam.",
    why: "The operator's choice for a Vietnamese app (2026-12-03).",
  },
  // Privacy
  {
    page: "/privacy",
    verdict: "keep",
    text: "Coach runs on Anthropic's Claude API.",
    why: `${STACK}, Coach model.`,
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "Files you upload and the PDFs you export are stored in Cloudflare R2.",
    why: `${STACK}, hosting.`,
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "Our servers run on Railway in Singapore, our database is Neon Postgres in Singapore, and Cloudflare carries traffic to opencv.me.",
    why: `${STACK}, hosting and database.`,
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "We send log-in codes and account emails through Resend.",
    why: `${STACK}, email.`,
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "Sentry receives error reports, PostHog in the EU receives product analytics, and Langfuse receives Coach traces, so we can fix problems.",
    why: `${STACK}, errors, analytics and traces.`,
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "We use cookies only to keep you logged in.",
    why: "The session cookie is the only cookie the server sets.",
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "The public site has no analytics.",
    why: "src/site loads no analytics script.",
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "When you delete a job or a paper, we keep it for 30 days so you can restore it, then delete it for good.",
    why: "Soft-delete purge after 30 days (deletion).",
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "When you delete your account, we delete your data and your files, ask our analytics and tracing services to delete your records, and email you to confirm.",
    why: "Account deletion in the architecture.",
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "We do not sell your data.",
    why: "No data sale exists or is planned.",
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "Vietnam's Law on Personal Data Protection (Law No. 91/2025/QH15) and its decrees protect your personal data.",
    why: "In force since 2026-01-01, replacing Decree 13/2023/ND-CP.",
  },
  {
    page: "/privacy",
    verdict: "keep",
    text: "You can reach us at hi@opencv.me.",
    why: "The old app's sender address. The operator confirms the mailbox before cutover.",
  },
]

/** Words the old site used for things the new product does not have. */
export const RETIRED: readonly { pattern: RegExp; why: string }[] = [
  { pattern: /\bInbox\b/, why: "Inbox is gone" },
  { pattern: /\bPitch\b/, why: "Pitch is retired" },
  { pattern: /\bProof\b/, why: "Proof is retired" },
  { pattern: /\bSaved\b/, why: "Saved is not a stage; the first stage is Maybe?" },
  { pattern: /\bLight\b/, why: "plans are Free and Pro" },
  { pattern: /\bMax\b/, why: "plans are Free and Pro" },
  { pattern: /\bdaily (caps?|limits?)\b/i, why: "the limit is weekly" },
  { pattern: /billed monthly in USD/i, why: "no billing in v1" },
  { pattern: /\bsign[- ]?(in|up|out)\b/i, why: "the product says Log in and Log out" },
]

export type BuiltPage = { path: string; text: string }

/** The minimum text a legal page needs before it counts as written. */
const LEGAL_MIN_CHARS = 1000

/** Every reason the built site must not ship. Empty means it can. */
export function checkSite(
  pages: readonly BuiltPage[],
  claims: readonly Claim[] = CLAIMS,
): string[] {
  const errors: string[] = []
  const byPath = new Map(pages.map((p) => [p.path, p.text]))

  for (const claim of claims) {
    const on = byPath.get(claim.page)
    if (claim.verdict === "unreviewed") {
      errors.push(`claim on ${claim.page} is unreviewed: "${claim.text}"`)
    } else if (claim.verdict === "remove") {
      for (const page of pages) {
        if (page.text.includes(claim.text))
          errors.push(`removed claim is back on ${page.path}: "${claim.text}"`)
      }
    } else if (on === undefined) {
      errors.push(`claim names a page that was not built: ${claim.page}`)
    } else if (!on.includes(claim.text)) {
      errors.push(`claim no longer matches the copy on ${claim.page}: "${claim.text}"`)
    }
  }

  for (const page of pages) {
    for (const { pattern, why } of RETIRED) {
      const hit = page.text.match(pattern)
      if (hit) errors.push(`retired word "${hit[0]}" on ${page.path} (${why})`)
    }
  }

  for (const path of ["/terms", "/privacy"]) {
    const text = byPath.get(path)
    if (text === undefined || text.length < LEGAL_MIN_CHARS) errors.push(`${path} is empty`)
  }

  return errors
}

export type Fingerprint = { words: number; hash: string }

/**
 * The invented Stories that came with the old design file (#489), stored only as hashes of
 * their names and quotes so the text itself never ships again. Each is the first 16 hex chars
 * of sha256 over the words, folded, lowercased and joined by one space (see `words`).
 */
const WITHHELD_FINGERPRINTS: readonly Fingerprint[] = [
  { words: 3, hash: "81f01f97192b1e4b" },
  { words: 20, hash: "015dd117ca1cc454" },
  { words: 3, hash: "2e01690d3588784f" },
  { words: 11, hash: "097c23cd37e611a4" },
  { words: 3, hash: "ff66fe782429c653" },
  { words: 8, hash: "8f83237486ed9091" },
  { words: 3, hash: "d921860a47b06172" },
  { words: 7, hash: "2fcc902451924684" },
  { words: 3, hash: "8b6cb5d804050148" },
  { words: 10, hash: "adbbf3935c938d8e" },
  { words: 3, hash: "496f3b243b52c04d" },
  { words: 10, hash: "63447c72f9ff244b" },
  { words: 3, hash: "7241805f25e13c5b" },
  { words: 8, hash: "3768558e1c637129" },
]

/** Wording that makes a claim about results or users. Each hit must be a listed claim. */
const CLAIM_SHAPES: readonly RegExp[] = [
  /\b\d+(?:\.\d+)?\s*(?:days?|weeks?|months?)\s+to\s+(?:an?\s+)?(?:offer|interview|job|hire)\b/i,
  /\b\d[\d,.]*\s*[kKmM]?\+?\s+(?:users|people|job seekers|candidates|customers|members|hires|offers)\b/i,
  /\b\d+(?:\.\d+)?\s*(?:%|x|times)\s+(?:more|faster|higher|better|likelier)\b/i,
  /\b(?:trusted|loved|used|chosen) by\b/i,
  /\b(?:landed|got) (?:an? )?(?:offer|job|interview)s? (?:in|within)\b/i,
]

export type BuiltAsset = { path: string; text: string }

/** Folded the way search folds (`domain/text.ts`): marks stripped and đ read as d, so a respelling without accents still matches. */
function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/** Undoes the `\uXXXX` escapes a bundler may write into string literals. */
function unescapeJs(text: string): string {
  return text.replace(
    /\\u(?:\{([0-9a-fA-F]{1,6})\}|([0-9a-fA-F]{4}))/g,
    (_, braced: string | undefined, plain: string | undefined) =>
      String.fromCodePoint(Number.parseInt(braced ?? plain ?? "0", 16)),
  )
}

const hash16 = (run: string) => createHash("sha256").update(run).digest("hex").slice(0, 16)

/** The fingerprint of a run of text, as WITHHELD_FINGERPRINTS stores it. */
export function fingerprint(text: string): Fingerprint {
  const run = words(text)
  return { words: run.length, hash: hash16(run.join(" ")) }
}

function hasWithheldText(text: string, withheld: readonly Fingerprint[]): boolean {
  const all = words(text)
  const hashes = new Set(withheld.map((f) => `${f.words}:${f.hash}`))
  for (const length of new Set(withheld.map((f) => f.words))) {
    for (let i = 0; i + length <= all.length; i++) {
      if (hashes.has(`${length}:${hash16(all.slice(i, i + length).join(" "))}`)) return true
    }
  }
  return false
}

/**
 * Every reason a built file must not ship, for every file in dist/site: HTML, JS, CSS, JSON,
 * the sitemap. Hydration copies all copy into the JS, so a check of the HTML alone misses it.
 */
export function checkAssets(
  assets: readonly BuiltAsset[],
  claims: readonly Claim[] = CLAIMS,
  withheld: readonly Fingerprint[] = WITHHELD_FINGERPRINTS,
): string[] {
  const errors: string[] = []
  const listed = claims.filter((c) => c.verdict === "keep" || c.verdict === "rewrite")

  for (const story of STORIES) {
    if (story.verdict !== "keep") {
      errors.push(`Story "${story.name}" is not marked keep: delete it or confirm consent`)
    }
  }

  for (const asset of assets) {
    // Tags can split a run of words in raw HTML, so HTML is also read as the text a reader sees.
    const raw = unescapeJs(asset.text)
    const text = asset.path.endsWith(".html") ? `${raw}\n${pageText(raw)}` : raw
    if (hasWithheldText(text, withheld)) errors.push(`withheld Story text in ${asset.path}`)
    for (const claim of claims) {
      if (claim.verdict === "remove" && text.includes(claim.text)) {
        errors.push(`removed claim is back in ${asset.path}: "${claim.text}"`)
      }
    }
    for (const shape of CLAIM_SHAPES) {
      for (const hit of text.matchAll(new RegExp(shape.source, `${shape.flags}g`))) {
        if (!listed.some((c) => c.text.includes(hit[0]))) {
          errors.push(`claim not in claims.ts in ${asset.path}: "${hit[0]}"`)
        }
      }
    }
  }

  return [...new Set(errors)]
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  nbsp: " ",
  "#x27": "'",
  "#39": "'",
}

/** The words a reader or a crawler sees in a built page: text, alt and label attributes, meta content. */
export function pageText(html: string): string {
  const attributes = [...html.matchAll(/\s(?:alt|aria-label|content|title)="([^"]*)"/g)].map(
    (m) => m[1],
  )
  const text = html.replace(/<[^>]+>/g, " ")
  return [text, ...attributes]
    .join(" ")
    .replace(/&(#x27|#39|amp|lt|gt|quot|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "")
    .replace(/\s+/g, " ")
    .trim()
}
