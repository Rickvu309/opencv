import { describe, expect, it } from "vitest"
import { undoneLine } from "./coach.ts"

describe("undoneLine", () => {
  it("counts only what came back, and never claims an undo that did not happen", () => {
    expect(undoneLine(0, 0)).toBe("Nothing left to undo.")
    expect(undoneLine(0, 2)).toBe("Nothing undone. 2 were already kept or undone.")
    expect(undoneLine(1, 0)).toBe("Undid 1 change.")
    expect(undoneLine(3, 1)).toBe("Undid 3 changes. 1 was already kept or undone.")
  })
})
