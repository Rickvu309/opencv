import { describe, expect, it } from "vitest"
import { type ExportJob, boardCsv, csvCell } from "./account-export.ts"

const job = (over: Partial<ExportJob>): ExportJob => ({
  number: 1,
  role: "Designer",
  company: "Lumière",
  stage: "maybe",
  deadline: null,
  link: null,
  appliedOn: null,
  followUpOn: null,
  replyBy: null,
  closedOn: null,
  note: "",
  ...over,
})

describe("apply/jobs.csv never hands a spreadsheet a formula", () => {
  it.each([
    ['=HYPERLINK("http://x.test","cv")', `"'=HYPERLINK(""http://x.test"",""cv"")"`],
    ["+1 555 0100", "'+1 555 0100"],
    ["-2+3", "'-2+3"],
    ["@SUM(A1:A2)", "'@SUM(A1:A2)"],
    ["\tcmd", "'\tcmd"],
    ["\rcmd", `"'\rcmd"`],
  ])("prefixes %j with a quote", (value, expected) => {
    expect(csvCell(value)).toBe(expected)
  })

  it("leaves ordinary text, numbers and empty cells alone", () => {
    expect(csvCell("Product Designer")).toBe("Product Designer")
    expect(csvCell("a=b")).toBe("a=b")
    expect(csvCell(12)).toBe("12")
    expect(csvCell(null)).toBe("")
  })

  it("neutralizes a crafted role, company and note in the exported board", () => {
    const csv = boardCsv([job({ role: "=cmd|' /C calc'!A0", company: "@evil", note: "+x" })])
    const row = csv.split("\r\n")[1]
    expect(row).toBe("1,'=cmd|' /C calc'!A0,'@evil,maybe,,,,,,,'+x")
  })
})
