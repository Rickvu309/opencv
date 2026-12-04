// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AuthLayout } from "./layout.tsx"

afterEach(cleanup)

describe("AuthLayout", () => {
  // axe: every log-in screen has one main landmark and no content outside a landmark.
  it("puts the brand in a banner and the form in the main landmark", () => {
    render(
      <AuthLayout>
        <form aria-label="Log in" />
      </AuthLayout>,
    )
    expect(screen.getAllByRole("main")).toHaveLength(1)
    expect(screen.getByRole("main").contains(screen.getByRole("form"))).toBe(true)
    expect(screen.getByRole("banner").textContent).toBe("opencv")
  })
})
