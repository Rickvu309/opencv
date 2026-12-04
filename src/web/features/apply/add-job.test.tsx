// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { JobDraft } from "../../../domain/apply/commands/job-add.ts"
import { AddJob, type AddOutcome } from "./add-job.tsx"

let captures: unknown[] = []
let reply: unknown = { status: "needs_text", link: null, reason: "site_blocks_fetch" }
let replyStatus = 200

beforeEach(() => {
  captures = []
  replyStatus = 200
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/apply/capture") {
        captures.push(JSON.parse(init?.body as string))
        return new Response(JSON.stringify(reply), {
          status: replyStatus,
          headers: { "content-type": "application/json" },
        })
      }
      return new Response("{}", { status: 404 })
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function setup(outcome: AddOutcome = { kind: "added" }) {
  const added: JobDraft[] = []
  const onClose = vi.fn()
  const onOpenJob = vi.fn()
  render(
    <AddJob
      personId="1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b"
      open
      onOpen={() => {}}
      onClose={onClose}
      onAdd={async (input) => {
        added.push(input)
        return outcome
      }}
      onOpenJob={onOpenJob}
      findJob={() => null}
    />,
  )
  return { added, onClose, onOpenJob }
}

const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement

describe("AddJob", () => {
  test("a capture the Weekly limit stops says why and keeps what was typed", async () => {
    reply = { code: "limit_reached", resetsAt: "2026-12-07T00:00:00.000Z", reached: false }
    replyStatus = 429
    setup()
    fireEvent.change(field("Role"), { target: { value: "Brand intern" } })
    fireEvent.paste(field("Job link"), {
      clipboardData: { getData: () => "Kite Studio is hiring a Brand intern in Ho Chi Minh City." },
    })
    expect(
      await screen.findByText(
        /^Stopped because your Weekly limit is nearly used; it resets \w+day at /,
      ),
    ).toBeTruthy()
    expect(field("Role").value).toBe("Brand intern")
    expect(screen.getByRole("button", { name: /Add job/ })).toHaveProperty("disabled", false)
  })

  test("opens with focus in Job link and role and company off autocomplete", () => {
    setup()
    expect(document.activeElement).toBe(field("Job link"))
    expect(field("Role").autocomplete).toBe("off")
    expect(field("Company").autocomplete).toBe("off")
  })

  test("W5.11 blocks Add job until a role is typed", async () => {
    const { added } = setup()
    fireEvent.change(field("Company"), { target: { value: "Kite Studio" } })
    fireEvent.click(screen.getByRole("button", { name: /Add job/ }))
    expect(await screen.findByText("Add the role to save this job.")).toBeTruthy()
    expect(field("Role").getAttribute("aria-invalid")).toBe("true")
    expect(added).toEqual([])

    fireEvent.change(field("Role"), { target: { value: "Brand intern" } })
    fireEvent.change(field("Deadline"), { target: { value: "05/12/2026" } })
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Add job/ })))
    expect(added).toEqual([
      { role: "Brand intern", company: "Kite Studio", deadline: "2026-12-05", url: null },
    ])
  })

  test("stores typed Vietnamese in NFC", async () => {
    const { added } = setup()
    fireEvent.change(field("Role"), {
      target: { value: "Thực tập sinh Marketing".normalize("NFD") },
    })
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Add job/ })))
    expect(added[0]?.role).toBe("Thực tập sinh Marketing".normalize("NFC"))
  })

  test("opens Paste the job text in place when the link can't be read, and the text fills the fields", async () => {
    setup()
    const link = "https://www.topcv.vn/viec-lam/brand-intern/2350001.html"
    fireEvent.change(field("Job link"), { target: { value: link } })
    fireEvent.blur(field("Job link"))
    const text = (await screen.findByLabelText("Paste the job text")) as HTMLTextAreaElement
    expect(captures).toHaveLength(1)

    reply = {
      status: "filled",
      link,
      source: "model",
      fields: { role: "Brand intern", company: "Kite Studio", deadline: "2026-12-05" },
    }
    fireEvent.change(text, { target: { value: "Brand intern\nCông ty: Kite Studio" } })
    fireEvent.blur(text)
    await waitFor(() => expect(field("Role").value).toBe("Brand intern"))
    expect(field("Company").value).toBe("Kite Studio")
    expect(field("Deadline").value).toBe("05/12/2026")
    expect(captures[1]).toMatchObject({ link, text: "Brand intern\nCông ty: Kite Studio" })
  })

  test("W5.10 shows the job already on the board, which opens on click, and blocks Add job", async () => {
    reply = {
      status: "duplicate",
      job: { id: "j1", number: 12, role: "Marketing intern", company: "Lumière", stage: "maybe" },
    }
    const { onOpenJob, added } = setup()
    fireEvent.change(field("Job link"), {
      target: { value: "lumiere.vn/careers/marketing-intern" },
    })
    fireEvent.blur(field("Job link"))
    expect(await screen.findByText("This job is already on your board")).toBeTruthy()
    expect((screen.getByRole("button", { name: /Add job/ }) as HTMLButtonElement).disabled).toBe(
      true,
    )
    fireEvent.click(screen.getByRole("button", { name: /Marketing intern/ }))
    expect(onOpenJob).toHaveBeenCalledWith("j1", "maybe")
    expect(added).toEqual([])
  })

  test("Escape and Cancel close without adding", () => {
    const { onClose, added } = setup()
    fireEvent.keyDown(field("Role"), { key: "Escape" })
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(added).toEqual([])
  })

  test("sends an address link to the server, which refuses it, and opens the paste box", async () => {
    reply = { status: "needs_text", link: "http://169.254.169.254/", reason: "fetch_failed" }
    setup()
    fireEvent.change(field("Job link"), { target: { value: "http://169.254.169.254/" } })
    fireEvent.blur(field("Job link"))
    expect(await screen.findByLabelText("Paste the job text")).toBeTruthy()
    expect(captures).toEqual([expect.objectContaining({ link: "http://169.254.169.254/" })])
  })

  test("after too many reads in a row, asks to wait a few minutes", async () => {
    reply = { code: "rate_limited", retryAt: "2026-12-07T00:10:00.000Z" }
    replyStatus = 429
    setup()
    fireEvent.change(field("Job link"), { target: { value: "https://lumiere.vn/careers/2" } })
    fireEvent.blur(field("Job link"))
    expect((await screen.findAllByText(/try again in a few minutes/)).length).toBeGreaterThan(0)
  })
})
