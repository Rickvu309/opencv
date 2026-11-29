export type Mail = { to: string; subject: string; text: string }

export type Mailer = {
  send(mail: Mail): Promise<void>
  /** Mail sent through the log transport, newest last. Null for real transports. */
  outbox: Mail[] | null
}

const OUTBOX_SIZE = 50

export function logMailer(print: (line: string) => void = console.log): Mailer {
  const outbox: Mail[] = []
  return {
    outbox,
    async send(mail) {
      outbox.push(mail)
      if (outbox.length > OUTBOX_SIZE) outbox.shift()
      print(`mail to=${mail.to} subject=${JSON.stringify(mail.subject)}`)
    },
  }
}

/** Resend's HTTP API, sent from the Tokyo region per 01-tech-stack.md. */
export function resendMailer(apiKey: string, from: string): Mailer {
  return {
    outbox: null,
    async send(mail) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text }),
      })
      if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`)
    },
  }
}
