export type Mail = { to: string; subject: string; text: string }

/** The language a code mail is written in: the page's, sent with the request. */
export type MailLocale = "en" | "vi"
export const mailLocale = (value: unknown): MailLocale => (value === "vi" ? "vi" : "en")

const IGNORE = {
  en: "If you didn't ask for it, you can ignore this email.",
  vi: "Nếu bạn không yêu cầu mã này, bạn có thể bỏ qua email này.",
}
const subject = (code: string, locale: MailLocale) =>
  locale === "vi" ? `Mã opencv của bạn là ${code}` : `Your opencv code is ${code}`

export function loginCodeMail(to: string, code: string, locale: MailLocale): Mail {
  const body =
    locale === "vi"
      ? `Mã opencv của bạn là ${code}. Mã dùng được trong 5 phút, trên trình duyệt bạn đã yêu cầu.`
      : `Your opencv code is ${code}. It works for 5 minutes, in the browser where you asked for it.`
  return { to, subject: subject(code, locale), text: `${body}\n\n${IGNORE[locale]}` }
}

export function emailChangeCodeMail(to: string, code: string, locale: MailLocale): Mail {
  const body =
    locale === "vi"
      ? `Nhập ${code} trong Cài đặt để dùng địa chỉ này làm email opencv của bạn. Mã dùng được trong 5 phút.`
      : `Enter ${code} in Settings to make this your opencv email. It works for 5 minutes.`
  return { to, subject: subject(code, locale), text: `${body}\n\n${IGNORE[locale]}` }
}

export type Mailer = {
  send(mail: Mail): Promise<void>
  /** Mail sent through the log transport, newest last. Null for real transports. */
  outbox: Mail[] | null
}

/** Per address, so a busy stack never pushes out the code a log-in is about to read. */
const OUTBOX_PER_ADDRESS = 5
const OUTBOX_ADDRESSES = 2_000

export function logMailer(print: (line: string) => void = console.log): Mailer {
  const outbox: Mail[] = []
  return {
    outbox,
    async send(mail) {
      outbox.push(mail)
      const mine = outbox.filter((m) => m.to === mail.to)
      if (mine.length > OUTBOX_PER_ADDRESS) outbox.splice(outbox.indexOf(mine[0]!), 1)
      if (outbox.length > OUTBOX_PER_ADDRESS * OUTBOX_ADDRESSES) outbox.shift()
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
