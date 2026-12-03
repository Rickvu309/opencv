import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { canonicalKeyOf, parseJobLink } from "./canonical.ts"

const key = (raw: string) => parseJobLink(raw)?.key ?? null

describe("parseJobLink", () => {
  it("drops tracking parameters and the fragment", () => {
    expect(
      key(
        "https://lumiere.vn/careers/marketing-intern?utm_source=fb&utm_campaign=x&fbclid=abc#apply",
      ),
    ).toBe("lumiere.vn/careers/marketing-intern")
    expect(key("https://lumiere.vn/careers/intern?gclid=1&trk=2&refId=3&ref=4&id=9")).toBe(
      "lumiere.vn/careers/intern?id=9",
    )
    expect(parseJobLink("https://lumiere.vn/jobs/a?utm_medium=x&b=2&a=1")?.url).toBe(
      "https://lumiere.vn/jobs/a?a=1&b=2",
    )
  })

  it("folds mobile, www and country hosts into one", () => {
    expect(key("https://m.facebook.com/groups/123/posts/456/")).toBe("facebook:123/456")
    expect(key("https://www.facebook.com/groups/123/permalink/456")).toBe("facebook:123/456")
    expect(key("https://vn.linkedin.com/jobs/view/4299327123")).toBe("linkedin:4299327123")
    expect(key("https://WWW.Lumiere.VN/careers/x/")).toBe(key("https://lumiere.vn/careers/x"))
    expect(key("https://mobile.topcv.vn/viec-lam/business-analyst/2354367.html")).toBe(
      "topcv:2354367",
    )
  })

  it("keys known sites on their job id", () => {
    expect(
      key("https://careerviet.vn/vi/tim-viec-lam/ke-toan-tong-hop.35C8EE7E.html?src=list"),
    ).toBe("careerviet:35C8EE7E")
    expect(key("https://careerviet.vn/en/search-job/general-accountant.35c8ee7e.html")).toBe(
      "careerviet:35C8EE7E",
    )
    expect(key("https://www.topcv.vn/viec-lam/x/2360710.html")).toBe("topcv:2360710")
    expect(key("https://www.topcv.vn/brand/acme/tuyen-dung/x-j1090169.html")).toBe("topcv:1090169")
    expect(
      key("https://www.vietnamworks.com/general-accountant-1794448015851396722-2117456-jd"),
    ).toBe("vietnamworks:2117456")
    expect(key("https://www.vietnamworks.com/ke-toan-1986550-jv")).toBe("vietnamworks:1986550")
    expect(
      key("https://itviec.com/it-jobs/security-architect-itviec-recruitment-consulting-0302"),
    ).toBe("itviec:security-architect-itviec-recruitment-consulting-0302")
    expect(key("https://www.linkedin.com/jobs/view/product-manager-at-acme-4306602044/")).toBe(
      "linkedin:4306602044",
    )
    expect(key("https://www.linkedin.com/jobs/search/?currentJobId=4489012458&keywords=pm")).toBe(
      "linkedin:4489012458",
    )
  })

  it("falls back to the normalized link on a site page that is not a job", () => {
    expect(key("https://careerviet.vn/vi/tim-viec-lam/")).toBe("careerviet.vn/vi/tim-viec-lam")
  })

  it("accepts a pasted link without its scheme", () => {
    expect(parseJobLink("lumiere.vn/careers/marketing-intern")?.url).toBe(
      "https://lumiere.vn/careers/marketing-intern",
    )
  })

  it("refuses what is not a web link", () => {
    for (const raw of [
      "",
      "Marketing intern at Lumière",
      "ftp://lumiere.vn/x",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "https://user:pw@lumiere.vn/x",
      "localhost/jobs",
    ]) {
      expect(parseJobLink(raw), raw).toBeNull()
    }
  })

  it("gives every post in the G4 set a site key", () => {
    const set = JSON.parse(
      readFileSync(
        new URL("../../../../tests/fixtures/job-posts/set.json", import.meta.url),
        "utf8",
      ),
    ) as { id: string; site: string; url: string }[]
    for (const post of set) {
      expect(canonicalKeyOf(post.url), post.id).toMatch(new RegExp(`^${post.site}:`))
    }
  })
})
