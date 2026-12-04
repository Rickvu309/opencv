import { Outlet, createRootRoute } from "@tanstack/react-router"
import { SessionExpired } from "../features/auth/session-expired.tsx"

export const Route = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <SessionExpired />
    </>
  ),
  notFoundComponent: () => <p>Not found</p>,
})
