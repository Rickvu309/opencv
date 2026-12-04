import { readFileSync, readdirSync } from "node:fs"
import { describe, expect, it } from "vitest"

/**
 * From launch on (0013), the release before a deploy must run on the new schema, because a
 * rollback redeploys the previous image on the same database (docs/runbook.md, Roll back).
 * So a migration may only expand: new tables, indexes, and columns that are nullable or have a
 * default. A contract step (drop, rename, NOT NULL on an existing column) goes in its own later
 * release and is listed here with the oldest release that may still run against it.
 */
const FIRST_GUARDED = 13
const CONTRACTS: Record<string, string> = {
  // Resets CVs in the old form. A release before it cannot read the CVs written after it.
  "0014_reset_cv_papers.sql": "v1.2.0",
}

const UNSAFE = [
  /\bDROP\s+(TABLE|COLUMN)\b/i,
  /\bRENAME\b/i,
  /\bSET\s+NOT\s+NULL\b/i,
  /\bALTER\s+COLUMN\s+"?\w+"?\s+(SET\s+DATA\s+)?TYPE\b/i,
  /\bDELETE\s+FROM\b/i,
  /\bTRUNCATE\b/i,
]

export function unsafeStatements(sqlText: string): string[] {
  return sqlText
    .split("--> statement-breakpoint")
    .map((s) => s.replace(/--[^\n]*/g, "").trim())
    .filter((s) => {
      if (UNSAFE.some((re) => re.test(s))) return true
      const add = /\bADD\s+COLUMN\b(.*)$/is.exec(s)
      return !!add && /\bNOT\s+NULL\b/i.test(add[1] ?? "") && !/\bDEFAULT\b/i.test(add[1] ?? "")
    })
}

describe("migrations from launch on", () => {
  it("flags a NOT NULL column without a default, and allows the expand forms", () => {
    expect(unsafeStatements(`ALTER TABLE "t" ADD COLUMN "a" text NOT NULL;`)).toHaveLength(1)
    expect(
      unsafeStatements(
        `ALTER TABLE "t" ADD COLUMN "a" text;--> statement-breakpoint\nALTER TABLE "t" ADD COLUMN "b" integer DEFAULT 0 NOT NULL;`,
      ),
    ).toEqual([])
    expect(unsafeStatements(`DELETE FROM "t";`)).toHaveLength(1)
  })

  it("only expand the schema, so the previous release still runs after a rollback", () => {
    const dir = new URL("./migrations/", import.meta.url)
    const found = readdirSync(dir)
      .filter(
        (f) => f.endsWith(".sql") && Number(f.slice(0, 4)) >= FIRST_GUARDED && !(f in CONTRACTS),
      )
      .flatMap((f) =>
        unsafeStatements(readFileSync(new URL(f, dir), "utf8")).map((s) => `${f}: ${s}`),
      )
    expect(found).toEqual([])
  })
})
