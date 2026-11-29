import type { Auth } from "better-auth"
import type { Ctx } from "../kernel/ctx"
import type { UserId } from "../kernel/ids"
import type { Clock, Zone } from "../kernel/time"
import type { PlanId } from "./plans"

export { PLANS } from "./plans"
export type { PlanDef, PlanId } from "./plans"

export type StartPage = "coach" | "paper" | "apply"

export interface Settings {
  readonly userId: UserId
  readonly name: string
  readonly zone: Zone
  readonly startPage: StartPage
  readonly plan: PlanId
  readonly notifyEmail: boolean
  readonly notifyBrowser: boolean
}

/** What the Site and the HTTP adapter know about a visitor. No Better Auth types leak past here. */
export interface Visitor {
  readonly userId: UserId
  readonly settings: Settings
}

export interface AccountModule {
  /** The only place a cookie becomes a user. Cheap miss when no session cookie is present. */
  visitor(headers: Headers): Promise<Visitor | null>
  /** Builds the Ctx every other facade is opened with. Reads zone once, so one request sees one clock. */
  ctxFor(visitor: Visitor): Ctx<{ kind: "person" }>
  settings(userId: UserId): Promise<Settings>
  /** Zone change moves the Coach week boundary by hours; documented, not migrated. */
  setPrefs(ctx: Ctx, patch: Partial<Pick<Settings, "zone" | "startPage" | "notifyEmail" | "notifyBrowser">>): Promise<Settings>
  clockFor(zone: Zone): Clock
}

export function createAccount(deps: { auth: Auth }): AccountModule {
  throw new Error("not implemented")
}
