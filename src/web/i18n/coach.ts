import { type Instant, type Zone, dateParts, daysBetween, localDateOf } from "../../domain/time.ts"

// English copy for the Coach screens. OC-17 moves these into Lingui catalogs.

export const COACH = {
  greeting: "How can I help?",
  newChat: "New chat",
  newChatShortcut: "⌘ N",
  chats: "Chats",
  searchChats: "Search chats",
  noChats: "No chats yet.",
  noMatches: "No chats match.",
  moreIdeas: "More ideas",
  placeholder: "Ask Coach anything",
  placeholderReply: "Reply…",
  placeholderWorking: "Coach is working. You can keep typing.",
  placeholderAnswer: "Or type your answer",
  send: "Send",
  stop: "Stop",
  attach: "Attach a file",
  removeFile: (name: string) => `Remove ${name}`,
  somethingElse: "Something else",
  stopped: "Stopped",
  open: "Open",
  copy: "Copy",
  copied: "Copied",
  undoChanges: "Undo changes",
  undoFailed: "Couldn't undo those changes. Try again.",
  changesUndone: "Changes undone",
  approve: "Approve",
  deny: "Deny",
  proposalWaiting: "Waiting for you. Nothing changes until you approve.",
  proposalApproved: "Approved. The job moved.",
  proposalDenied: "Denied. Nothing changed.",
  proposalStale: "This job changed since. Ask Coach again.",
  proposalExpired: "Closed because you undid this run's changes.",
  proposalFailed: "Couldn't reach Coach. Try again.",
  keep: "Keep",
  undo: "Undo",
  keepAll: "Keep all",
  chatsOnCv: "Chats on this CV",
  chatsOnLetter: "Chats on this letter",
  askCoach: "Ask Coach",
  weeklyUsage: "Weekly usage",
  seeAll: "See all",
  closePanel: "Close Coach",
  openPanel: "Coach",
  addFromPaper: "Add from Paper",
  addJob: "Add a job from Apply",
  pasteJobLink: "Paste a job link",
  uploadAFile: "Upload a file",
  recent: "Recent",
  noLinkCopied: "Copy a job link first, then paste it here.",
  selection: "Selection",
  removeContext: (name: string) => `Remove ${name}`,
  capHeadline: "You've used this week's Coach chats.",
  upgrade: "Upgrade",
  chatMissing: "This chat isn't here. It may have been deleted.",
  sendFailed: "Coach couldn't get that message. Try again.",
  tooFast: "You're sending quickly. Wait a few seconds, then send again.",
  uploadTooLarge: (name: string) => `${name} is over 10 MB.`,
  uploadUnsupported: (name: string) => `${name} isn't a file Coach can read.`,
  uploadFailed: (name: string) => `${name} didn't upload. Try again.`,
} as const

export type Idea = { readonly label: string; readonly icon: IdeaIcon }
export type IdeaIcon =
  | "file-text"
  | "briefcase"
  | "messages-square"
  | "mail"
  | "calendar"
  | "handshake"
  | "send"
  | "scale"
  | "circle-user"
  | "building-2"
  | "target"

/** W2.1. */
export const IDEAS: readonly Idea[] = [
  { label: "Review my CV", icon: "file-text" },
  { label: "Find roles", icon: "briefcase" },
  { label: "Prep an interview", icon: "messages-square" },
  { label: "Write a cover letter", icon: "mail" },
  { label: "Plan my week", icon: "calendar" },
  { label: "Negotiate an offer", icon: "handshake" },
]

/** W4.2: a new CV's ideas. The first opens Import; the others are sent as messages. */
export const CV_IDEAS = {
  title: "Start your CV with Coach",
  hint: "Pick one, or ask anything below.",
  importCv: "Turn my old CV into a Paper",
  prompts: [
    "Write a first draft from my notes",
    "Turn my LinkedIn into a CV",
    "What should a student CV include?",
  ],
} as const

/** Import (G1f) and its review screen. */
export const IMPORT = {
  reading: (name: string) => `Reading ${name}…`,
  readingHint: "Coach copies each line into your new Paper. Nothing is added.",
  reviewTitle: "Check your new Paper",
  allPlaced: "Every line of your file found a place.",
  unplaced: (n: number) => `${n} ${n === 1 ? "line" : "lines"} didn't find a place`,
  unplacedHint: "These are left out of the Paper. Copy any you want to keep.",
  lineNumber: (n: number) => `Line ${n}`,
  keep: "Keep",
  discard: "Discard",
  discarded: "Paper discarded",
  failed: "Coach couldn't read that file. Try again.",
  unreadable: (name: string) => `${name} has no text Coach can read.`,
  tooLong: (name: string) => `${name} is too long for a CV.`,
  tooLarge: (name: string) => `${name} is over 10 MB.`,
  unsupported: (name: string) => `${name} isn't a PDF or Word file.`,
} as const

/** W2.3: More ideas puts these ahead of the W2.1 set. */
export const MORE_IDEAS: readonly Idea[] = [
  { label: "Follow up on an application", icon: "send" },
  { label: "Compare two offers", icon: "scale" },
  { label: "Improve my LinkedIn", icon: "circle-user" },
  { label: "Companies hiring now", icon: "building-2" },
  { label: "Set a weekly goal", icon: "target" },
]

const seconds = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

export const workedFor = (ms: number) => `Worked for ${seconds(ms)}`
export const workingFor = (ms: number) => `Working, ${seconds(ms)}`

/** W2.8: "3 changes · fits one page". */
export function changesLine(changes: number, fits: boolean | null): string {
  const count = `${changes} ${changes === 1 ? "change" : "changes"}`
  if (fits === null) return count
  return `${count} · ${fits ? "fits one page" : "runs past one page"}`
}

export const uploadingLine = (n: number) => `Uploading ${n} ${n === 1 ? "file" : "files"}`

const KIND_LABELS: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WEBP",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "text/plain": "Text",
}

/** W2.10: "PDF · 2 pages". */
export function fileLine(mediaType: string, pages: number | null): string {
  const kind = KIND_LABELS[mediaType] ?? "File"
  return pages === null ? kind : `${kind} · ${pages} ${pages === 1 ? "page" : "pages"}`
}

/** The browser's zone, which every Coach date reads in. */
export function browserZone(): Zone {
  return Intl.DateTimeFormat().resolvedOptions().timeZone as Zone
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const LONG_WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

function clockTime(at: Instant, zone: Zone): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(at))
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0)
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00"
  return `${hour}:${minute}`
}

export type ChatGroup = "Today" | "Yesterday" | "Last 7 days" | "Older"
export const CHAT_GROUPS: readonly ChatGroup[] = ["Today", "Yesterday", "Last 7 days", "Older"]

/** W2.2: which group a chat sits in, by the local date it was last touched. */
export function chatGroup(at: Instant, now: Instant, zone: Zone): ChatGroup {
  const days = daysBetween(localDateOf(at, zone), localDateOf(now, zone))
  if (days <= 0) return "Today"
  if (days === 1) return "Yesterday"
  if (days < 7) return "Last 7 days"
  return "Older"
}

/** W2.2's right column: "9:41" today, "Tue" within the week, "Oct 21" before that. */
export function chatTime(at: Instant, now: Instant, zone: Zone): string {
  const group = chatGroup(at, now, zone)
  if (group === "Today") return clockTime(at, zone)
  const { month, day, weekday } = dateParts(localDateOf(at, zone))
  if (group === "Older") return `${MONTHS[month - 1]} ${day}`
  return WEEKDAYS[weekday - 1] ?? ""
}

/** The stamp over a chat: "Today 9:41". */
export function chatStamp(at: Instant, now: Instant, zone: Zone): string {
  const group = chatGroup(at, now, zone)
  const time = clockTime(at, zone)
  if (group === "Today" || group === "Yesterday") return `${group} ${time}`
  const { month, day } = dateParts(localDateOf(at, zone))
  return `${MONTHS[month - 1]} ${day} ${time}`
}

/** W2.6: "Resets Monday at 7:00." */
export function resetsLine(resetsAt: Instant, zone: Zone): string {
  const { weekday } = dateParts(localDateOf(resetsAt, zone))
  return `Resets ${LONG_WEEKDAYS[weekday - 1]} at ${clockTime(resetsAt, zone)}.`
}

/**
 * A Coach reply, a job capture or a CV import that stopped at the Weekly limit, in one sentence:
 * "Stopped because your Weekly limit is nearly used; it resets Monday at 7:00."
 */
export function limitStopLine(resetsAt: Instant, zone: Zone, reached: boolean): string {
  const { weekday } = dateParts(localDateOf(resetsAt, zone))
  const when = `${LONG_WEEKDAYS[weekday - 1]} at ${clockTime(resetsAt, zone)}`
  return reached
    ? `Stopped because your Weekly limit is used up; it resets ${when}.`
    : `Stopped because your Weekly limit is nearly used; it resets ${when}.`
}

/** W2.6's composer: "Coach is back Monday". */
export function backLine(resetsAt: Instant, zone: Zone): string {
  const { weekday } = dateParts(localDateOf(resetsAt, zone))
  return `Coach is back ${LONG_WEEKDAYS[weekday - 1]}`
}

/** After "Undo changes": how many came back and how many were already kept. */
export function undoneLine(undone: number, kept: number): string {
  if (undone === 0 && kept === 0) return "Nothing left to undo."
  const base =
    undone === 0 ? "Nothing undone." : undone === 1 ? "Undid 1 change." : `Undid ${undone} changes.`
  if (kept === 0) return base
  return `${base} ${kept === 1 ? "1 was" : `${kept} were`} already kept or undone.`
}

/** The pending changes on the Paper, over the Coach panel. */
export function pendingLine(n: number): string {
  return n === 1 ? "1 change" : `${n} changes`
}
