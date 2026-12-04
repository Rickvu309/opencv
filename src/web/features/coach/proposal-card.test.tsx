// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ProposalCard } from "./proposal-card.tsx"

afterEach(cleanup)

const proposal = {
  t: "proposal",
  proposalId: "p1",
  copy: { kind: "move_job", job: "Lumière", to: "interview" },
} as const

describe("ProposalCard", () => {
  it("reads approved while the run's changes stand", () => {
    render(<ProposalCard proposal={proposal} status="approved" />)
    expect(screen.getByText("Approved. The job moved.")).toBeTruthy()
  })

  it("reads undone once the person undid the run's changes, not that the job moved", () => {
    render(<ProposalCard proposal={proposal} status="approved" closed />)
    expect(screen.getByText("Approved, then undone. The job moved back.")).toBeTruthy()
    expect(screen.queryByText("Approved. The job moved.")).toBeNull()
  })

  it("closes a waiting card when the run is undone", () => {
    render(<ProposalCard proposal={proposal} status="open" closed />)
    expect(screen.getByText("Closed because you undid this run's changes.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
  })
})
