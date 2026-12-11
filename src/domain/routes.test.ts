import { describe, expect, it } from "vitest"
import { legacyAppPath, safeNext, startPath } from "./routes.ts"

describe("legacyAppPath", () => {
  it("sends the old Coach and Paper paths to Home, Chats and My CVs", () => {
    expect(legacyAppPath("/coach")).toBe("/home")
    expect(legacyAppPath("/coach/")).toBe("/home")
    expect(legacyAppPath("/coach/7b0c")).toBe("/chats/7b0c")
    expect(legacyAppPath("/paper")).toBe("/cvs")
    expect(legacyAppPath("/paper/9a1e")).toBe("/cvs/9a1e")
  })

  it("leaves every other path alone", () => {
    for (const path of ["/", "/home", "/cvs/9a1e", "/coaching", "/paperwork", "/apply"]) {
      expect(legacyAppPath(path)).toBeNull()
    }
  })
})

describe("startPath", () => {
  it("opens Home unless the person chose another start page", () => {
    expect(startPath(null)).toBe("/home")
    expect(startPath("coach")).toBe("/home")
    expect(startPath("cvs")).toBe("/cvs")
    expect(startPath("apply")).toBe("/apply")
  })
})

describe("safeNext", () => {
  it("keeps an app path with its query and hash", () => {
    expect(safeNext("/apply?job=12#notes")).toBe("/apply?job=12#notes")
    expect(safeNext("/cvs/abc")).toBe("/cvs/abc")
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
