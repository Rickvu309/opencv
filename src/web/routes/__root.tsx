import { HeadContent, Outlet, createRootRoute } from "@tanstack/react-router"
import { SessionExpired } from "../features/auth/session-expired.tsx"
import { NotFound } from "../shell/dead-end.tsx"
import { Toaster } from "../ui/toast.tsx"

export const Route = createRootRoute({
  component: () => (
    <>
      <HeadContent />
      <Outlet />
      <SessionExpired />
      <Toaster />
    </>
  ),
  notFoundComponent: NotFound,
})
