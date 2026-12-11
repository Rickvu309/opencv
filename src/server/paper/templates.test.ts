import { describe, expect, it } from "vitest"
import { TEMPLATES } from "../../domain/paper/templates.ts"
import { templatePreviews } from "./templates.ts"

describe("Template previews", () => {
  it("renders the same sample CV once in every template", () => {
    const previews = templatePreviews()
    expect(previews.map((p) => p.id)).toEqual([...TEMPLATES])
    for (const { id, page } of previews) {
      expect(page).toContain(`data-template="${id}"`)
      expect(page).toContain("Linh Nguyen")
      expect(page).toContain("Campus room booking app")
    }
  })
})
