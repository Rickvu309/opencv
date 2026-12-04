import { createFileRoute, redirect } from "@tanstack/react-router"
import { isCompact } from "../../lib/compact.ts"

/** Desktop opens the first page beside the Settings nav; phones list the pages on the You tab. */
export const Route = createFileRoute("/_app/settings/")({
  beforeLoad: () => {
    if (isCompact()) throw redirect({ to: "/you", replace: true })
    throw redirect({ to: "/settings/$section", params: { section: "preferences" }, replace: true })
  },
})
