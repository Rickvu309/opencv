import { readFileSync, readdirSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { foldForSearch } from "../../../domain/text.ts"
import { deadlineOf, htmlToText, readJobPosting } from "./jsonld.ts"

const FIXTURES = new URL("../../../../tests/fixtures/job-posts/", import.meta.url)
const labels = JSON.parse(readFileSync(new URL("labels.json", FIXTURES), "utf8")) as Record<
  string,
  { role: string[]; company: string[] | null; deadline: string | null }
>
const pages = readdirSync(new URL("pages/", FIXTURES)).filter((f) => f.endsWith(".html"))

const folded = (s: string) => foldForSearch(s).replace(/\s+/g, " ").trim()

describe("readJobPosting on the G4 CareerViet pages", () => {
  it("covers all 11", () => expect(pages).toHaveLength(11))

  for (const file of pages) {
    const id = file.replace(".html", "")
    it(`${id} reads role, company and deadline with no model`, () => {
      const html = readFileSync(new URL(`pages/${file}`, FIXTURES), "utf8")
      const label = labels[id]
      const fields = readJobPosting(html)
      expect(fields).not.toBeNull()
      if (!fields || !label) return
      expect(label.role.some((r) => folded(fields.role ?? "").includes(folded(r)))).toBe(true)
      expect(label.company?.some((c) => folded(fields.company ?? "") === folded(c))).toBe(true)
      expect(fields.deadline).toBe(label.deadline)
    })
  }
})

describe("readJobPosting", () => {
  const page = (json: unknown) =>
    `<html><head><script type="application/ld+json">${JSON.stringify(json)}</script></head></html>`

  it("finds a posting inside @graph and arrays, with entities decoded", () => {
    const fields = readJobPosting(
      page({
        "@graph": [
          { "@type": "WebSite", name: "x" },
          [
            {
              "@type": ["Thing", "JobPosting"],
              title: "Marketing intern &amp; content",
              hiringOrganization: "Lumière",
              description: "<p>Make posts.</p><ul><li>Vietnamese</li></ul>",
            },
          ],
        ],
      }),
    )
    expect(fields).toEqual({
      role: "Marketing intern & content",
      company: "Lumière",
      deadline: null,
      text: "Make posts.\n\n- Vietnamese",
    })
  })

  it("skips broken blocks and pages without a posting", () => {
    expect(readJobPosting('<script type="application/ld+json">{oops</script>')).toBeNull()
    expect(readJobPosting(page({ "@type": "Organization", name: "Lumière" }))).toBeNull()
    expect(readJobPosting("<p>no json</p>")).toBeNull()
  })
})

describe("deadlineOf", () => {
  it("keeps the written calendar date with no zone conversion", () => {
    expect(deadlineOf("2026-12-29T23:59:00Z")).toBe("2026-12-29")
    expect(deadlineOf("2026-12-05T00:30:00+07:00")).toBe("2026-12-05")
    expect(deadlineOf("2026-12-05")).toBe("2026-12-05")
  })

  it("leaves anything else empty", () => {
    for (const value of [undefined, "", "soon", "2026-13-40", "05/12/2026"]) {
      expect(deadlineOf(value), String(value)).toBeNull()
    }
  })
})

describe("htmlToText", () => {
  it("drops scripts and keeps line breaks", () => {
    expect(htmlToText("<h1>Role</h1><script>x()</script><p>A&nbsp;b</p>")).toBe("Role\nA b")
  })

  it("skips deeply nested or oversized JSON-LD instead of failing", () => {
    const posting = '{"@type":"JobPosting","title":"Designer"}'
    const deep = `${"[".repeat(20_000)}${posting}${"]".repeat(20_000)}`
    const big = `[${Array(60_000).fill(posting).join(",")}]`
    for (const block of [deep, big]) {
      const html = `<script type="application/ld+json">${block}</script>`
      expect(() => readJobPosting(html)).not.toThrow()
      expect(readJobPosting(html)).toBeNull()
    }
  })
})
