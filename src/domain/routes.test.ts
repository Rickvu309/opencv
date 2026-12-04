import { describe, expect, it } from "vitest"
import { safeNext } from "./routes.ts"

describe("safeNext", () => {
  it("keeps an app path with its query and hash", () => {
    expect(safeNext("/apply?job=12#notes")).toBe("/apply?job=12#notes")
    expect(safeNext("/paper/abc")).toBe("/paper/abc")
  })

  it("refuses anything a browser could resolve off the app", () => {
    for (const next of [
      "https://evil.example/apply",
      "//evil.example/apply",
      "/\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "apply",
    ]) {
      expect(safeNext(next)).toBeNull()
    }
  })

  it("refuses the log-in screens, unknown paths and dot segments", () => {
    for (const next of [
      "/login",
      "/login/code",
      "/welcome",
      "/",
      "/elsewhere",
      "/apply/../login",
    ]) {
      expect(safeNext(next)).toBeNull()
    }
  })
})
