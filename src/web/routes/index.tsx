import { createFileRoute, redirect } from "@tanstack/react-router"
import { knownMe } from "../lib/session.ts"

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const me = await knownMe().catch(() => null)
    throw redirect({ href: me ? me.startPath : "/login", replace: true })
  },
})
