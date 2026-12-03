import type { StartPage } from "../../domain/routes.ts"

// English copy for Settings (W6). OC-17 moves these into Lingui catalogs.
// Pro has a Weekly limit too, so no line here promises unlimited use.

export const PRO_PERKS = [
  "Three times the Weekly limit",
  "Stronger Coach model",
  "Priority support",
] as const

export const START_PAGE_LABELS: Record<StartPage, string> = {
  coach: "Coach",
  paper: "Paper",
  apply: "Apply",
}

export const planLabel = (plan: "free" | "pro") => (plan === "pro" ? "Pro" : "Free")
export const onPlan = (plan: "free" | "pro") => `You're on the ${planLabel(plan)} plan.`

export const SETTINGS = {
  saveFailed: "Couldn't save that. Try again.",
  preferences: {
    interface: "Interface",
    timeZone: "Time zone",
    timeZoneHint: "Used for interviews and deadlines",
    startPage: "Start page",
    startPageHint: "What opens when you log in",
    notifications: "Notifications",
    email: "Email",
    browser: "Browser",
    browserHint: "While opencv is open",
    enabled: "Enabled",
    off: "Off",
  },
  usage: {
    coachUsage: "Coach usage",
    thisWeek: "This week",
    used: (percent: number) => `${percent}% used`,
    needMore: "Need more?",
    needMoreHint: "Pro has three times the Weekly limit.",
    upgradeToPro: "Upgrade to Pro",
  },
  billing: {
    allPlans: "All plans",
    freePlan: "Free plan",
    freeHint: "$0 a month. Limited Coach chats on the basic model.",
    proPlan: "Pro plan",
    proHint: "$9 a month. A higher Weekly limit and the stronger Coach model.",
    upgradeToPro: "Upgrade to Pro",
    proPrice: "$9 a month. Cancel anytime.",
    upgradeNow: "Upgrade now",
    full: "Pro is full right now",
    onWaitlist: "On the waitlist",
    waitingFor: (email: string) =>
      `You're on the waitlist. We'll email ${email} when your spot is ready.`,
    joinedToast: "Thanks for waiting. Keep using Free until your spot is ready.",
  },
  waitlist: {
    badge: "PRO",
    title: "Sorry, we're full",
    body: "Pro filled up faster than we planned. Join the waitlist and we'll save you the next spot.",
    email: "Email",
    join: "Join waitlist",
    foot: "We'll email you once, when your spot is ready.",
    notNow: "Not now",
    invalid: "Enter an email address like name@example.com.",
  },
  account: {
    profile: "Profile",
    changePhoto: "Change photo",
    photoFailed: "That photo didn't upload. Use a PNG, JPEG or WebP under 5 MB.",
    name: "Name",
    email: "Email",
    emailHint: "We send log-in codes here",
    changeEmail: "Change email",
    newEmail: "New email",
    sendCode: "Send code",
    codeSentTo: (email: string) => `Enter the 6-digit code we sent to ${email}.`,
    code: "Code",
    confirm: "Confirm",
    cancel: "Cancel",
    emailChanged: (email: string) => `Your email is now ${email}.`,
    emailErrors: {
      schema: "Enter an email address like name@example.com.",
      same_email: "That's already your email.",
      email_taken: "That email belongs to another account.",
      limit_reached: "Wait a minute before asking for another code.",
      wrong_code: "That code isn't right. Check it and try again.",
      expired: "That code expired. Send a new one.",
      failed: "Something went wrong. Try again.",
    } as Record<string, string>,
    data: "Data",
    export: "Export",
    exporting: "Exporting…",
    exportTitle: "Export your data",
    exportHint: "Paper and Apply as files",
    exportFailed: "The export didn't finish. Try again.",
    logOut: "Log out",
    logOutHint: "Logged in on this device",
    deleteAccount: "Delete account",
    deleteHint: "Removes your Paper and Apply jobs",
  },
  deleteDialog: {
    title: "Delete your account?",
    body: "All your Paper and Apply jobs go with it. This can't be undone.",
    typeToConfirm: "Type DELETE to confirm",
    cancel: "Cancel",
    confirm: "Delete account",
    deleting: "Deleting…",
    failed: "Your account wasn't deleted. Try again.",
  },
} as const
