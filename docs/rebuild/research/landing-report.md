# Old landing site at `archive/v1`

Read-only grounding for "keep the old landing page", written 2026-11-29 from `git show archive/v1:...`, a build and test run of the tag in a throwaway worktree, and the live site. Screenshots of the old pages were taken from `vite preview` of the tag.

## What it is

- Production `https://opencv.me` still serves `archive/v1`. `https://opencv.me/version.txt` returns `7d440f55...`. A Caddy container serves the built SPA on two hosts. `opencv.me` is the public site and `app.opencv.me` is the app.
- The landing is a lazy-loaded part of the one old SPA. It is client-rendered only. There is no prerender and no SSR. Every public URL returns the same `index.html` with title "opencv" and an empty `#root`. Titles and descriptions appear only after JavaScript runs, because React 19 hoists `<title>` and `<meta>` from each page component.
- SEO today has no og or twitter tags, no canonical, no JSON-LD, no `robots.txt` or `sitemap.xml` (both return `index.html` with 200), and soft 404s. `/blog` is missing from `PUBLIC_PATHS` in `web-origins.ts`, so `app.opencv.me/blog` serves a duplicate with 200.
- There are no API calls, analytics, waitlist or notify requests in the landing. Every CTA links to `/sign-in`.

## Pages

| Route         | Component                                                                 | Title                                       |
| ------------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| `/`           | `features/landing/landing-page.tsx`                                       | "opencv. Get your butt in your dream seat." |
| `/pricing`    | `landing-pricing.tsx`                                                     | "opencv. Pricing"                           |
| `/about`      | `about/about-page.tsx`                                                    | "opencv. About"                             |
| `/help`       | `help/help-page.tsx`, client-side search                                  | "opencv. Help"                              |
| `/stories`    | `landing-stories-page.tsx`, 7 stories from `landing-stories-content.json` | "opencv. Stories"                           |
| `/blog`       | `blog/blog-index.tsx`                                                     | "opencv. Blog"                              |
| `/blog/$slug` | `blog/blog-post.tsx`, 7 posts in `blog/posts/*.ts`                        | "opencv. <post title>"                      |
| 404           | `features/app-shell/not-found-page.tsx`                                   | "opencv", status 200                        |

There are no Terms or Privacy pages. `landing-page.test.tsx` asserts their absence, and open issue #652 says sign-in asks users to accept documents that do not exist. The new W1 boards repeat that footer.

## How `/` decides

`indexRoute.beforeLoad` in `apps/web/src/router.tsx` works as follows:

1. On the public host it shows the landing with no session check.
2. Otherwise it calls `checkSession()`, retrying after 200 ms and 600 ms. A signed-out visitor goes to `/sign-in` on the app host and sees the landing on a single origin. A signed-in visitor goes to the start page, default `/apply`.
3. On a single origin, first paint waits for the session call. With no API reachable it measured about 1.6 s to first paint.

## Size and dependencies

- 10,661 lines of TS and TSX plus 5,587 lines of CSS. `figures/oc` alone is 4,340 TS and 2,639 CSS lines.
- It vendors `packages/stageshow`: 44 of its 45 files, about 6.3k lines.
- 17 test files with 68 tests, all passing at the tag.
- The landing chunk is 142 KB (40.5 KB gzip), and `landing-page.css` is 77 KB (15 KB gzip). `/` transferred 334 KB across 61 JS files, plus 72 KB of Inter fonts. `public/landing` is 1.2 MB, 1.0 MB of it story photos. The 12 `logo-*.webp` files are unused.
- Mostly plain CSS reading about 40 old custom properties from `packages/ui/src/styles/globals.css`, for example `--primary #294b70`, plus `--ss-*` tokens from stageshow. Tailwind is used lightly.
- Imports leaving the folder:
  - `@tanstack/react-router` (`Link`, `useParams`, `notFound`) in 8 files.
  - `@workspace/ui` button, dialog (Base UI), field, input, focus-ring and `cn`.
  - `@workspace/stageshow/kit/*` in 4 phone-scene files.
  - `@/components/app-logo.tsx`, `@/components/signature-button.ts`, `@/lib/web-origins-env.ts` (`documentHref`), `@/lib/use-media-query.ts`.
  - No `@workspace/domain` imports.

## Content that contradicts the new design

All copy is English and hard-coded in TypeScript constants. The figures and copy describe the old product:

- **Figures.** `figures/oc/app-shell.tsx` (lines 149 to 186) has a sidebar with Inbox (badge 4), Coach, Jobs, Paper, Apply and Pitch. `figures/oc/apply-board.tsx` (the hero) shows Saved, Applied, Interview and Offer, with Closed hidden, and Board, List and Calendar pills. `figures/oc/apply-job.tsx` is the old job page. `figures/phone/apply-scene.tsx` says a job "joins Saved". `figures/phone/coach-scene.tsx` shows Approve, then Applied. `figures/oc/pitch-page.tsx` and `proof-page.tsx` (1,681 lines) are imported but never rendered.
- **`landing-copy.ts`.** "move it from Saved to Offer", and a logo strip claiming users interviewed at Stripe, Figma, Notion, Vercel, Airbnb, Shopify and Coinbase. That claim is unverifiable and uses trademarks.
- **`pricing-content.ts`.** Free $0 and Pro $9 match. Pro lists "Early access to Proof and Pitch", the FAQ says "By card, billed monthly in USD", and it claims "Integrations: Gmail, Calendar, Drive" and "Board, list and calendar". There is no waitlist.
- **`help-copy.ts`.** Old stages, Free, Light and Max modes with daily caps of 20, 10 and 5, "a free model" for Free, "Pro is granted by hand", "The product stays in English", and Google sign-in only "when turned on".
- **`about-copy.ts:64` and blog posts.** Old stages. `stop-mass-applying.ts` says to move a job quiet for two weeks to Closed, where the new rule moves it to Not now after 30 days.
- **Stories.** 7 named people with portraits and outcome stats arrived from the design file in #489. The repo has no record that they are real customers.

## Gotchas

- 49 commits between 2026-10-24 and 2026-11-27 (+25.4k, −7.8k lines). It was rebuilt against the old design at least four times (#247, #344, #370, #438), and the figures were replaced twice (#491, #1586).
- `scripts/lib/landing-sticky-hover.mjs` fails any `:hover` rule outside `@media (hover: hover)`. It was added after the logo marquee froze on phone taps (#1586).
- `landing-redirect-warmup.isolated.test.ts` exists because the signed-in redirect to the lazy `/apply` chunk raced test cleanup (#1135).
- `landing-contrast.test.ts` pins one `color-mix` at 59.7%, the lowest value that passes 4.5:1 with the old tokens.
- `use-landing-fonts.ts` reads `document.fonts` in a reducer initializer, so it crashes in a prerender. `DesktopFigure` starts at `scale(0)`.
- Open issues: #502 (story link style), #292 (Vite bump added preloaded chunks), #652 (no terms or privacy), #57 (no funnel analytics).

## Options weighed for keeping it

- **(a) Port into the new SPA as public routes.** Least effort. SEO stays as poor as today, and every landing visit loads the app entry and waits on a session check.
- **(b) Separate prerendered build served by Hono.** A second Vite entry and a prerender script of about 100 to 300 lines write one HTML file per route plus `sitemap.xml` and `robots.txt`. Hono serves them before the SPA fallback. Hono checks the session server-side and redirects a signed-in visitor on `/` with no client round trip. It needs `Link` replaced by `<a>` in 8 files, client-only figures, and a fix to `use-landing-fonts.ts`. Inline `style` attributes in the markup need a CSP allowance or classes. The explainer recommended this option.
- **(c) Freeze the old build output.** About 50 lines of Hono code. It boots the whole old app router, calls the old API, and locks in every contradiction above. Only useful as a stopgap.
