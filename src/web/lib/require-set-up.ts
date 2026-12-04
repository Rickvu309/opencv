import { redirect } from "@tanstack/react-router"
import { type Me, fetchMe, knownMe } from "./session.ts"

/** The guard for every signed-in screen: log in first, then finish the first run. */
export async function requireSetUp(next: string): Promise<Me> {
  let me = await knownMe()
  // The first run changes the person, so a cached unfinished one is fetched again.
  if (me && (me.needsName || !me.setUp)) me = await fetchMe()
  if (!me) throw redirect({ to: "/login", search: { next }, replace: true })
  if (me.needsName || !me.setUp) throw redirect({ to: "/welcome", search: { next }, replace: true })
  return me
}
