import type { APIRequestContext } from "@playwright/test"

/** Logs `email` in on this request context through the real code path and the log outbox. */
export async function logIn(request: APIRequestContext, email: string): Promise<string> {
  await request.post("/api/login/code", { data: { email } })
  const [mail] = (await (
    await request.get(`/api/dev/outbox?to=${encodeURIComponent(email)}`)
  ).json()) as { code: string }[]
  const res = await request.post("/api/login/verify", { data: { email, code: mail!.code } })
  if (!res.ok()) throw new Error(`log-in failed: ${res.status()} ${await res.text()}`)
  return ((await res.json()) as { next: string }).next
}

export async function sessionCookie(request: APIRequestContext): Promise<string> {
  const { cookies } = await request.storageState()
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ")
}
