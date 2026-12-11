// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest"
import { TAB_MEMORY } from "../lib/session.ts"
import { TAB_ROOTS, readTabMemory, rememberTab, tabOf } from "./tabs.ts"

afterEach(() => sessionStorage.clear())

describe("tabOf", () => {
  test("puts each product's pages on its tab, and Settings on You", () => {
    expect(tabOf("/home")).toBe("home")
    expect(tabOf("/chats/3f1c")).toBe("home")
    expect(tabOf("/cvs")).toBe("cvs")
    expect(tabOf("/cvs/9a1e")).toBe("cvs")
    expect(tabOf("/apply/12")).toBe("apply")
    expect(tabOf("/you")).toBe("you")
    expect(tabOf("/settings/billing")).toBe("you")
  })

  test("belongs to no tab outside the app or on a look-alike path", () => {
    expect(tabOf("/")).toBeNull()
    expect(tabOf("/login")).toBeNull()
    expect(tabOf("/applyx")).toBeNull()
    expect(tabOf("/youth")).toBeNull()
  })
})

describe("tab memory", () => {
  test("starts every tab on its first page", () => {
    expect(readTabMemory()).toEqual(TAB_ROOTS)
  })

  test("reopens each tab where it was left, search included", () => {
    rememberTab("/apply/12")
    rememberTab("/settings/billing?waitlist=1")
    rememberTab("/chats/abc")
    expect(readTabMemory()).toEqual({
      home: "/chats/abc",
      cvs: "/cvs",
      apply: "/apply/12",
      you: "/settings/billing?waitlist=1",
    })
  })

  test("ignores paths outside the tabs", () => {
    rememberTab("/login")
    expect(readTabMemory()).toEqual(TAB_ROOTS)
  })

  test("drops a stored path that belongs to another tab or is not a path", () => {
    sessionStorage.setItem(
      TAB_MEMORY,
      JSON.stringify({ apply: "/cvs/1", home: 7, cvs: "https://evil.example/cvs" }),
    )
    expect(readTabMemory()).toEqual(TAB_ROOTS)
    sessionStorage.setItem(TAB_MEMORY, "not json")
    expect(readTabMemory()).toEqual(TAB_ROOTS)
  })
})
