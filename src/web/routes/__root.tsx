import { Outlet, createRootRoute } from "@tanstack/react-router"
import { SessionExpired } from "../features/auth/session-expired.tsx"
import { Toaster } from "../ui/toast.tsx"

export const Route = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <SessionExpired />
      <Toaster />
    </>
  ),
  notFoundComponent: () => <p>Not found</p>,
})
