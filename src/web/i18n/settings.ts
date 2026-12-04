import { t } from "@lingui/core/macro"
import type { StartPage } from "../../domain/routes.ts"

// English copy for Settings (W6). OC-17 moves these into Lingui catalogs.
// Pro has a Weekly limit too, so no line here promises unlimited use.

export const PRO_PERKS = [
  t`Three times the Weekly limit`,
  t`Stronger Coach model`,
  t`Priority support`,
] as const

export const START_PAGE_LABELS: Record<StartPage, string> = {
  coach: t`Coach`,
  paper: t`Paper`,
  apply: t`Apply`,
}

export const planLabel = (plan: "free" | "pro") => (plan === "pro" ? t`Pro` : t`Free`)
export const onPlan = (plan: "free" | "pro") => t`You're on the ${planLabel(plan)} plan.`

export const SETTINGS = {
  saveFailed: t`Couldn't save that. Try again.`,
  preferences: {
    interface: t`Interface`,
    language: t`Language`,
    languageHint: t`Used for menus, buttons and messages`,
    browserLanguage: t`Same as this browser`,
    timeZone: t`Time zone`,
    timeZoneHint: t`Used for interviews and deadlines`,
    startPage: t`Start page`,
    startPageHint: t`What opens when you log in`,
    notifications: t`Notifications`,
    email: t`Email`,
    browser: t`Browser`,
    browserHint: t`While opencv is open`,
    enabled: t`Enabled`,
    off: t`Off`,
  },
  usage: {
    coachUsage: t`Coach usage`,
    thisWeek: t`This week`,
    used: (percent: number) => t`${percent}% used`,
    needMore: t`Need more?`,
    needMoreHint: t`Pro has three times the Weekly limit.`,
    upgradeToPro: t`Upgrade to Pro`,
  },
  billing: {
    allPlans: t`All plans`,
    freePlan: t`Free plan`,
    freeHint: t`$0 a month. Limited Coach chats on the basic model.`,
    proPlan: t`Pro plan`,
    proHint: t`$9 a month. A higher Weekly limit and the stronger Coach model.`,
    upgradeToPro: t`Upgrade to Pro`,
    proPrice: t`$9 a month. Cancel anytime.`,
    upgradeNow: t`Upgrade now`,
    full: t`Pro is full right now`,
    onWaitlist: t`On the waitlist`,
    waitingFor: (email: string) =>
      t`You're on the waitlist. We'll email ${email} when your spot is ready.`,
    joinedToast: t`Thanks for waiting. Keep using Free until your spot is ready.`,
  },
  waitlist: {
    badge: t`PRO`,
    title: t`Sorry, we're full`,
    body: t`Pro filled up faster than we planned. Join the waitlist and we'll save you the next spot.`,
    email: t`Email`,
    join: t`Join waitlist`,
    foot: t`We'll email you once, when your spot is ready.`,
    notNow: t`Not now`,
    invalid: t`Enter an email address like name@example.com.`,
  },
  account: {
    profile: t`Profile`,
    changePhoto: t`Change photo`,
    photoFailed: t`That photo didn't upload. Use a PNG, JPEG or WebP under 5 MB.`,
    name: t`Name`,
    email: t`Email`,
    emailHint: t`We send log-in codes here`,
    changeEmail: t`Change email`,
    newEmail: t`New email`,
    sendCode: t`Send code`,
    codeSentTo: (email: string) => t`Enter the 6-digit code we sent to ${email}.`,
    code: t`Code`,
    confirm: t`Confirm`,
    cancel: t`Cancel`,
    emailChanged: (email: string) => t`Your email is now ${email}.`,
    emailErrors: {
      schema: t`Enter an email address like name@example.com.`,
      same_email: t`That's already your email.`,
      email_taken: t`That email belongs to another account.`,
      limit_reached: t`Wait a minute before asking for another code.`,
      wrong_code: t`That code isn't right. Check it and try again.`,
      expired: t`That code expired. Send a new one.`,
      failed: t`Something went wrong. Try again.`,
    } as Record<string, string>,
    data: t`Data`,
    export: t`Export`,
    exporting: t`Exporting…`,
    exportTitle: t`Export your data`,
    exportHint: t`Paper and Apply as files`,
    exportFailed: t`The export didn't finish. Try again.`,
    logOut: t`Log out`,
    logOutHint: t`Logged in on this device`,
    deleteAccount: t`Delete account`,
    deleteHint: t`Removes your Paper and Apply jobs`,
  },
  deleteDialog: {
    title: t`Delete your account?`,
    body: t`All your Paper and Apply jobs go with it. This can't be undone.`,
    typeToConfirm: t`Type DELETE to confirm`,
    cancel: t`Cancel`,
    confirm: t`Delete account`,
    deleting: t`Deleting…`,
    failed: t`Your account wasn't deleted. Try again.`,
  },
} as const
