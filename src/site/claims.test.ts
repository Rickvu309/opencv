import { readdir, readFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
  type BuiltPage,
  CLAIMS,
  type Claim,
  checkAssets,
  checkSite,
  fingerprint,
  pageText,
} from "./claims.ts"
import { STORIES } from "./kept/stories.ts"
import { PAGE_MODULES } from "./page-modules.ts"
import { PUBLIC_PAGES } from "./pages.ts"

const SITE_DIR = fileURLToPath(new URL(".", import.meta.url))

/** Every source file of the site, tests left out, so the test reads what the bundler reads. */
async function siteSources(): Promise<{ path: string; text: string }[]> {
  const entries = await readdir(SITE_DIR, { recursive: true, withFileTypes: true })
  const files = entries.filter(
    (e) => e.isFile() && /\.(tsx?|css)$/.test(e.name) && !e.name.includes(".test."),
  )
  return Promise.all(
    files.map(async (e) => {
      const file = join(e.parentPath, e.name)
      return { path: relative(SITE_DIR, file), text: await readFile(file, "utf8") }
    }),
  )
}

const LEGAL = "We keep your data safe. ".repeat(60)

function site(extra: Partial<Record<string, string>> = {}): BuiltPage[] {
  const pages: Record<string, string> = {
    "/": "Get your butt in your dream seat. Maybe?, Applied, Interview, Offer.",
    "/terms": LEGAL,
    "/privacy": LEGAL,
    ...extra,
  }
  return Object.entries(pages).map(([path, text]) => ({ path, text: text ?? "" }))
}

const kept: Claim = {
  page: "/",
  verdict: "keep",
  text: "Get your butt in your dream seat.",
  why: "headline",
}

describe("checkSite", () => {
  it("passes a clean site", () => {
    expect(checkSite(site(), [kept])).toEqual([])
  })

  it.each([
    "Inbox",
    "Pitch",
    "Proof",
    "Saved",
    "Light",
    "Max",
    "daily caps",
    "daily limit",
    "billed monthly in USD",
    "Sign in",
    "sign up",
  ])("fails on the retired word %s", (word) => {
    const errors = checkSite(site({ "/": `Move it to ${word} today.` }), [])
    expect(errors.join("\n")).toContain("retired word")
  })

  it("fails while a claim is unreviewed", () => {
    const errors = checkSite(site(), [{ ...kept, verdict: "unreviewed" }])
    expect(errors).toEqual(['claim on / is unreviewed: "Get your butt in your dream seat."'])
  })

  it("fails when a removed claim comes back", () => {
    const errors = checkSite(site(), [{ ...kept, verdict: "remove" }])
    expect(errors.join("\n")).toContain("removed claim is back on /")
  })

  it("fails when the copy drifts from a reviewed claim", () => {
    const errors = checkSite(site(), [{ ...kept, text: "Land your dream job." }])
    expect(errors.join("\n")).toContain("no longer matches the copy on /")
  })

  it("fails while Terms or Privacy is empty or missing", () => {
    expect(checkSite(site({ "/terms": "" }), [])).toEqual(["/terms is empty"])
    const pages = site().filter((p) => p.path !== "/privacy")
    expect(checkSite(pages, [])).toEqual(["/privacy is empty"])
  })
})

// A made-up name, withheld the way the real ones are: by fingerprint only.
const WITHHELD = [fingerprint("Placeholder Ji-person")]

describe("checkAssets", () => {
  const js = (text: string) => [{ path: "_site/landing-nav-x.js", text }]
  const check = (assets: { path: string; text: string }[], claims: Claim[] = []) =>
    checkAssets(assets, claims, WITHHELD)

  it("passes clean built files", () => {
    expect(check([...js('const a="Log in"'), { path: "sitemap.xml", text: "<urlset/>" }])).toEqual(
      [],
    )
  })

  it("fails on withheld Story text in a JS chunk, however it is written", () => {
    for (const text of [
      '{name:"Placeholder Ji-person",role:"x"}',
      '{name:"PLACEHOLDER JI PERSON"}',
      '{name:"Placeholder Ji\\u002Dperson"}',
    ]) {
      expect(check(js(text))).toEqual(["withheld Story text in _site/landing-nav-x.js"])
    }
  })

  it("fails on withheld Story text spelled without its accents", () => {
    const accented = [fingerprint("Nguyễn Thị Đào")]
    const assets = [{ path: "_site/landing-nav-x.js", text: 'const n="Nguyen Thi Dao"' }]
    expect(checkAssets(assets, [], accented)).toEqual([
      "withheld Story text in _site/landing-nav-x.js",
    ])
  })

  it("fails on withheld Story text in HTML split by tags, CSS or the sitemap", () => {
    for (const [path, text] of [
      ["index.html", "<p>Placeholder</p><p>Ji-person</p>"],
      ["site.css", "/* Placeholder Ji-person */"],
      ["sitemap.xml", "<loc>https://opencv.me/stories/placeholder-ji-person</loc>"],
    ] as const) {
      expect(check([{ path, text }])).toEqual([`withheld Story text in ${path}`])
    }
  })

  it("fails on a claim about results that claims.ts does not list", () => {
    expect(check(js('{value:"2 weeks to an offer"}'))).toEqual([
      'claim not in claims.ts in _site/landing-nav-x.js: "2 weeks to an offer"',
    ])
    expect(check(js('"Trusted by 10,000 job seekers"'))).toHaveLength(2)
  })

  it("passes a claim about results that claims.ts lists", () => {
    const listed: Claim = { ...kept, text: "Most people land 3 weeks to an interview." }
    expect(check(js(`"${listed.text}"`), [listed])).toEqual([])
  })

  it("fails when a removed claim comes back in any built file", () => {
    const errors = check(js(`"${kept.text}"`), [{ ...kept, verdict: "remove" }])
    expect(errors.join("\n")).toContain("removed claim is back in _site/landing-nav-x.js")
  })
})

describe("the site's claims and pages", () => {
  it("has no unreviewed claim", () => {
    expect(CLAIMS.filter((c) => c.verdict === "unreviewed")).toEqual([])
  })

  it("names only pages that are built", () => {
    const paths = new Set(PUBLIC_PAGES.map((p) => p.path))
    for (const claim of CLAIMS.filter((c) => c.verdict !== "remove")) {
      expect(paths.has(claim.page), claim.page).toBe(true)
    }
  })

  it("lists no Story, since no real person has agreed to be shown", () => {
    expect(STORIES).toEqual([])
  })

  it("has no stories page, link, block or withheld Story text in the site source", async () => {
    expect(PUBLIC_PAGES.map((p) => p.path)).not.toContain("/stories")
    expect(Object.keys(PAGE_MODULES)).not.toContain("stories")
    const sources = await siteSources()
    expect(
      sources.filter((s) => /["'(]\/stories\b|#stories\b/.test(s.text)).map((s) => s.path),
    ).toEqual([])
    // claims.ts lists the removed claims by design, so it is the one file left out.
    expect(checkAssets(sources.filter((s) => s.path !== "claims.ts"))).toEqual([])
  })

  it("gives every public page its own title and description", () => {
    const titles = new Set(PUBLIC_PAGES.map((p) => p.title))
    const descriptions = new Set(PUBLIC_PAGES.map((p) => p.description))
    expect(titles.size).toBe(PUBLIC_PAGES.length)
    expect(descriptions.size).toBe(PUBLIC_PAGES.length)
  })
})

describe("pageText", () => {
  it("reads text, alt text and meta content, with entities decoded", () => {
    const html =
      '<head><meta name="description" content="Plans &amp; prices"></head><p>You&#x27;ve <b>done</b> more</p><img alt="The Apply board">'
    expect(pageText(html)).toBe("You've done more Plans & prices The Apply board")
  })
})
