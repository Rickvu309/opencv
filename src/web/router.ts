import { type RouterHistory, createRouter } from "@tanstack/react-router"
import { routeTree } from "./routeTree.gen.ts"
import { AppError } from "./shell/dead-end.tsx"

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, defaultErrorComponent: AppError, history })
}
