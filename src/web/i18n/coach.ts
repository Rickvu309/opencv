import { plural, t } from "@lingui/core/macro"
import type { StepCopy } from "../../domain/coach/events.ts"
import type { WeeklyUsage } from "../../domain/coach/limit.ts"
import { PLANS, type PlanId } from "../../domain/coach/plans.ts"
import { type Instant, type Zone, dateParts, daysBetween, localDateOf } from "../../domain/time.ts"
import { STAGE_LABELS } from "./stages.ts"
import { shortDate, weekdayName } from "./format.ts"

// English copy for the Coach screens. OC-17 moves these into Lingui catalogs.

export const COACH = {
  greeting: t`How can I help?`,
  newChat: t`New chat`,
  newChatShortcut: "⌘ N",
  chats: t`Chats`,
  searchChats: t`Search chats`,
  noChats: t`No chats yet.`,
  noMatches: t`No chats match.`,
  moreIdeas: t`More ideas`,
  placeholder: t`Ask Coach anything`,
  placeholderReply: t`Reply…`,
  placeholderWorking: t`Coach is working. You can keep typing.`,
  placeholderAnswer: t`Or type your answer`,
  send: t`Send`,
  stop: t`Stop`,
  attach: t`Attach a file`,
  addToChat: t`Add to chat`,
  jumpToLatest: t`Jump to latest`,
  removeFile: (name: string) => t`Remove ${name}`,
  somethingElse: t`Something else`,
  stopped: t`Stopped`,
  open: t`Open`,
  copy: t`Copy`,
  copied: t`Copied`,
  undoChanges: t`Undo changes`,
  undoFailed: t`Couldn't undo those changes. Try again.`,
  changesUndone: t`Changes undone`,
  approve: t`Approve`,
  deny: t`Deny`,
  proposalWaiting: t`Waiting for you. Nothing changes until you approve.`,
  proposalApproved: t`Approved. The job moved.`,
  proposalUndone: t`Approved, then undone. The job moved back.`,
  proposalDenied: t`Denied. Nothing changed.`,
  proposalStale: t`This job changed since. Ask Coach again.`,
  proposalExpired: t`Closed because you undid this run's changes.`,
  proposalFailed: t`Couldn't reach Coach. Try again.`,
  keep: t`Keep`,
  undo: t`Undo`,
  keepAll: t`Keep all`,
  chatsOnCv: t`Chats on this CV`,
  chatsOnLetter: t`Chats on this letter`,
  askCoach: t`Ask Coach`,
  weeklyUsage: t`Weekly usage`,
  seeAll: t`See all`,
  closePanel: t`Close Coach`,
  openPanel: t`Coach`,
  addFromPaper: t`Add from Paper`,
  addJob: t`Add a job from Apply`,
  pasteJobLink: t`Paste a job link`,
  uploadAFile: t`Upload a file`,
  recent: t`Recent`,
  noLinkCopied: t`Copy a job link first, then paste it here.`,
  selection: t`Selection`,
  removeContext: (name: string) => t`Remove ${name}`,
  capHeadline: t`You've used this week's Coach chats.`,
  upgrade: t`Upgrade`,
  chatMissing: t`This chat isn't here. It may have been deleted.`,
  sendFailed: t`Coach couldn't get that message. Try again.`,
  tooFast: t`You're sending quickly, so wait a few seconds before you send again.`,
  uploadTooLarge: (name: string) => t`${name} is over 10 MB.`,
  uploadUnsupported: (name: string) => t`${name} isn't a file Coach can read.`,
  uploadFailed: (name: string) => t`${name} didn't upload. Try again.`,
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
  { label: t`Review my CV`, icon: "file-text" },
  { label: t`Find roles`, icon: "briefcase" },
  { label: t`Prep an interview`, icon: "messages-square" },
  { label: t`Write a cover letter`, icon: "mail" },
  { label: t`Plan my week`, icon: "calendar" },
  { label: t`Negotiate an offer`, icon: "handshake" },
]

/** W4.2: a new CV's ideas. The first opens Import; the others are sent as messages. */
export const CV_IDEAS = {
  title: t`Start your CV with Coach`,
  hint: t`Pick one, or ask anything below.`,
  importCv: t`Turn my old CV into a Paper`,
  prompts: [
    t`Write a first draft from my notes`,
    t`Turn my LinkedIn into a CV`,
    t`What should a student CV include?`,
  ],
} as const

/** Import (G1f) and its review screen. */
export const IMPORT = {
  reading: (name: string) => t`Reading ${name}…`,
  readingHint: t`Coach copies each line into your new Paper. Nothing is added.`,
  reviewTitle: t`Check your new Paper`,
  allPlaced: t`Every line of your file found a place.`,
  unplaced: (n: number) =>
    plural(n, { one: "# line didn't find a place", other: "# lines didn't find a place" }),
  unplacedHint: t`These are left out of the Paper. Copy any you want to keep.`,
  lineNumber: (n: number) => t`Line ${n}`,
  keep: t`Keep`,
  discard: t`Discard`,
  discarded: t`Paper discarded`,
  failed: t`Coach couldn't read that file. Try again.`,
  unreadable: (name: string) => t`${name} has no text Coach can read.`,
  tooLong: (name: string) => t`${name} is too long for a CV.`,
  tooLarge: (name: string) => t`${name} is over 10 MB.`,
  unsupported: (name: string) => t`${name} isn't a PDF or Word file.`,
} as const

/** W2.3: More ideas puts these ahead of the W2.1 set. */
export const MORE_IDEAS: readonly Idea[] = [
  { label: t`Follow up on an application`, icon: "send" },
  { label: t`Compare two offers`, icon: "scale" },
  { label: t`Improve my LinkedIn`, icon: "circle-user" },
  { label: t`Companies hiring now`, icon: "building-2" },
  { label: t`Set a weekly goal`, icon: "target" },
]

const seconds = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

export const workedFor = (ms: number) => t`Worked for ${seconds(ms)}`
export const workingFor = (ms: number) => t`Working, ${seconds(ms)}`

/** W2.8: "3 changes · fits one page". */
export function changesLine(changes: number, fits: boolean | null): string {
  const count = plural(changes, { one: "# change", other: "# changes" })
  if (fits === null) return count
  return `${count} · ${fits ? t`fits one page` : t`runs past one page`}`
}

export const uploadingLine = (n: number) =>
  plural(n, { one: "Uploading # file", other: "Uploading # files" })

const KIND_LABELS: Record<string, string> = {
  "application/pdf": t`PDF`,
  "image/png": t`PNG`,
  "image/jpeg": t`JPEG`,
  "image/webp": t`WEBP`,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": t`Word`,
  "text/plain": t`Text`,
}

/** W2.10: "PDF · 2 pages". */
export function fileLine(mediaType: string, pages: number | null): string {
  const kind = KIND_LABELS[mediaType] ?? t`File`
  return pages === null ? kind : `${kind} · ${plural(pages, { one: "# page", other: "# pages" })}`
}

/** The browser's zone, which every Coach date reads in. */
export function browserZone(): Zone {
  return Intl.DateTimeFormat().resolvedOptions().timeZone as Zone
}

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

export const CHAT_GROUPS = ["Today", "Yesterday", "Last 7 days", "Older"] as const
export type ChatGroup = (typeof CHAT_GROUPS)[number]
export const CHAT_GROUP_LABELS: Record<ChatGroup, string> = {
  Today: t`Today`,
  Yesterday: t`Yesterday`,
  "Last 7 days": t`Last 7 days`,
  Older: t`Older`,
}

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
  const parts = dateParts(localDateOf(at, zone))
  if (group === "Older") return shortDate(parts)
  return weekdayName(parts.weekday)
}

/** The stamp over a chat: "Today 9:41". */
export function chatStamp(at: Instant, now: Instant, zone: Zone): string {
  const group = chatGroup(at, now, zone)
  const time = clockTime(at, zone)
  if (group === "Today" || group === "Yesterday") return `${CHAT_GROUP_LABELS[group]} ${time}`
  return `${shortDate(dateParts(localDateOf(at, zone)))} ${time}`
}

/** W2.6: "Resets Monday at 7:00." */
export function resetsLine(resetsAt: Instant, zone: Zone): string {
  const { weekday } = dateParts(localDateOf(resetsAt, zone))
  return t`Resets ${weekdayName(weekday, "long")} at ${clockTime(resetsAt, zone)}.`
}

/**
 * A Coach reply, a job capture or a CV import that stopped at the Weekly limit, in one sentence:
 * "Stopped because your Weekly limit is nearly used; it resets Monday at 7:00."
 */
export function limitStopLine(resetsAt: Instant, zone: Zone, reached: boolean): string {
  const { weekday } = dateParts(localDateOf(resetsAt, zone))
  const day = weekdayName(weekday, "long")
  const time = clockTime(resetsAt, zone)
  return reached
    ? t`Stopped because your Weekly limit is used up; it resets ${day} at ${time}.`
    : t`Stopped because your Weekly limit is nearly used; it resets ${day} at ${time}.`
}

/**
 * Under a Coach reply that stopped at its cap. The run's event says only `limit`, so the cause
 * comes from the week: with room left for another full run, the reply hit the per-run ceiling.
 */
export function runStopLine(
  usage: Pick<WeeklyUsage, "usedMicros" | "limitMicros" | "reached" | "resetsAt"> & {
    readonly plan: PlanId
  },
  zone: Zone,
): string {
  const room = usage.limitMicros - usage.usedMicros
  if (!usage.reached && room >= PLANS[usage.plan].perRunCeilingMicros) {
    return t`This reply reached the most one reply can use. Send another message to continue.`
  }
  return limitStopLine(usage.resetsAt, zone, usage.reached)
}

/** W2.6's composer: "Coach is back Monday". */
export function backLine(resetsAt: Instant, zone: Zone): string {
  const { weekday } = dateParts(localDateOf(resetsAt, zone))
  return t`Coach is back ${weekdayName(weekday, "long")}`
}

/** After "Undo changes": how many came back and how many were already kept. */
export function undoneLine(undone: number, kept: number): string {
  if (undone === 0 && kept === 0) return t`Nothing left to undo.`
  const base =
    undone === 0
      ? t`Nothing undone.`
      : plural(undone, { one: "Undid # change.", other: "Undid # changes." })
  if (kept === 0) return base
  return `${base} ${plural(kept, { one: "# was already kept or undone.", other: "# were already kept or undone." })}`
}

/** The pending changes on the Paper, over the Coach panel. */
export function pendingLine(n: number): string {
  return plural(n, { one: "# change", other: "# changes" })
}

/** What each tool shows as the active Run step while it works. Built per call, like the locale. */
const working = (): Record<string, string> => ({
  read_paper: t`Reading your Paper`,
  read_board: t`Reading your Apply board`,
  read_job: t`Reading a job`,
  capture_job_post: t`Reading the job post`,
  check_fit: t`Checking it still fits one page`,
  replace_text: t`Editing your Paper`,
  insert_block: t`Editing your Paper`,
  delete_block: t`Editing your Paper`,
  move_block: t`Editing your Paper`,
  job_add: t`Adding jobs to your board`,
  job_linkCv: t`Linking a CV to a job`,
  job_move: t`Moving a job`,
  paper_duplicate: t`Making a Tailored copy`,
})

const opDone = (): Record<Extract<StepCopy, { kind: "op_done" }>["op"], string> => ({
  replace_text: t`Rewrote a line`,
  insert_block: t`Added a line`,
  delete_block: t`Removed a line`,
  move_block: t`Moved a block`,
})

/** W2.5: a Run step's words, from the data the server sends. */
export function stepLine(copy: StepCopy): { readonly label: string; readonly detail?: string } {
  switch (copy.kind) {
    case "working":
      return { label: working()[copy.tool] ?? t`Working` }
    case "op_done":
      return { label: opDone()[copy.op] }
    case "read_paper": {
      const label = t`Read ${copy.title}`
      if (!copy.cv) return { label }
      const roles = plural(copy.cv.roles, { one: "# role", other: "# roles" })
      const bullets = plural(copy.cv.bullets, { one: "# bullet", other: "# bullets" })
      return { label, detail: t`${roles}, ${bullets}` }
    }
    case "read_board":
      return {
        label: t`Read your Apply board`,
        detail: plural(copy.jobs, { one: "# job", other: "# jobs" }),
      }
    case "read_job":
      return { label: t`Read the ${copy.company} job`, ...(copy.role ? { detail: copy.role } : {}) }
    case "read_post":
      return { label: t`Read the job post` }
    case "checked_fit": {
      const label = t`Check it still fits one page`
      if (copy.pages === null) return { label }
      return {
        label,
        detail:
          copy.pages <= 1
            ? t`Fits one page`
            : plural(copy.pages, { one: "# page", other: "# pages" }),
      }
    }
    case "jobs_added":
      return {
        label: plural(copy.count, {
          one: "Added a job to Maybe?",
          other: "Added # jobs to Maybe?",
        }),
      }
    case "cv_linked":
      return { label: copy.linked ? t`Linked the CV to the job` : t`Unlinked the CV` }
    case "job_moved":
      return { label: t`Moved a job to ${STAGE_LABELS[copy.to]}` }
    case "tailored_copy":
      return { label: t`Made a Tailored copy` }
    case "move_job": {
      const stage = STAGE_LABELS[copy.to]
      return { label: copy.job ? t`Move ${copy.job} to ${stage}` : t`Move this job to ${stage}` }
    }
  }
}

/** A Question card's deadline note: "Closes today", "Closes in 3 days". */
export const closesInLine = (days: number) =>
  days === 0 ? t`Closes today` : plural(days, { one: "Closes in # day", other: "Closes in # days" })
