import { describe, expect, it } from "vitest"
import { logMailer } from "./mail.ts"

describe("log outbox", () => {
  it("keeps a person's latest code while many other people log in", async () => {
    const mailer = logMailer(() => undefined)
    await mailer.send({ to: "linh@example.test", subject: "Your opencv code is 123456", text: "" })
    for (let i = 0; i < 500; i++) {
      await mailer.send({
        to: `p${i}@example.test`,
        subject: "Your opencv code is 000000",
        text: "",
      })
    }
    expect(mailer.outbox?.filter((m) => m.to === "linh@example.test")).toHaveLength(1)
  })

  it("keeps only the last few mails per address", async () => {
    const mailer = logMailer(() => undefined)
    for (let i = 0; i < 9; i++) {
      await mailer.send({ to: "linh@example.test", subject: `code ${i}`, text: "" })
    }
    expect(mailer.outbox?.map((m) => m.subject)).toEqual([
      "code 4",
      "code 5",
      "code 6",
      "code 7",
      "code 8",
    ])
  })
})
