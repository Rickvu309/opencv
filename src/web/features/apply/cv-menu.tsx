import { useNavigate } from "@tanstack/react-router"
import { Trans } from "@lingui/react/macro"
import { FileText, MessageCircle } from "lucide-react"
import { type ReactElement, useState } from "react"
import type { CvChoice } from "../../../domain/apply/job.ts"
import { systemClock } from "../../../domain/time.ts"
import { JOB_PAGE, editedAgo } from "../../i18n/apply.ts"
import { type DataKey, type PersonRequest, usePersonQuery } from "../../lib/person-query.ts"
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../ui/menu.tsx"
import { toast } from "../../ui/toast.tsx"
import { tailorForJob } from "../coach/api.ts"
import { useBoardActions } from "./card-menu.tsx"

const CVS: DataKey = ["cvs"]

async function readCvs(request: PersonRequest): Promise<CvChoice[]> {
  const res = await request("/api/reads/cv.list", { method: "POST", body: "{}" })
  if (!res.ok) throw new Error(`cv.list ${res.status}`)
  return ((await res.json()) as { cvs: CvChoice[] }).cvs
}

/**
 * W5.15: the person's CVs, most recently edited first, to link one to a job. "Tailor a copy
 * with Coach" copies the linked CV, or the latest one, links the copy and opens a chat on it.
 */
export function CvMenu({
  jobId,
  role,
  linkedId,
  trigger,
  onPick,
  onTailored,
}: {
  jobId: string
  /** The job's role, for the tailored copy's line. */
  role: string
  linkedId: string | null
  /** The element that opens the menu, rendered as the menu's trigger. */
  trigger: ReactElement<Record<string, unknown>>
  onPick: (cv: CvChoice) => void
  onTailored?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { personId } = useBoardActions()
  const navigate = useNavigate()
  const cvs = usePersonQuery(personId, CVS, readCvs, { enabled: open, staleTime: 30_000 })
  const clock = systemClock()
  const source = cvs.data?.find((cv) => cv.id === linkedId) ?? cvs.data?.[0]

  const tailor = async () => {
    if (!source) return
    setBusy(true)
    const chatId = crypto.randomUUID()
    const res = await tailorForJob({ chatId, jobId, paperId: source.id }).catch(() => null)
    setBusy(false)
    if (!res) {
      toast(JOB_PAGE.coachFailed)
      return
    }
    onTailored?.()
    void navigate({ to: "/chats/$chatId", params: { chatId } })
  }

  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger render={trigger} />
      <MenuPopup side="bottom" className="w-72">
        <p className="px-2 pt-1 pb-1.5 text-12 font-medium text-ink-muted">{JOB_PAGE.yourCvs}</p>
        {cvs.data?.length === 0 && (
          <p className="px-2 pb-2 text-13 text-ink-muted">{JOB_PAGE.noCvs}</p>
        )}
        {cvs.data?.map((cv) => (
          <MenuItem
            key={cv.id}
            onClick={() => onPick(cv)}
            className="h-auto py-1.5"
            aria-current={cv.id === linkedId ? "true" : undefined}
          >
            <span className="flex items-center gap-2.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-6 border border-line bg-card">
                <FileText aria-hidden className="size-3.5 text-ink-secondary" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-14 text-ink">{cv.title}</span>
                <span className="block text-12 text-ink-muted">
                  {editedAgo(cv.updatedAt, clock)}
                </span>
              </span>
            </span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem
          disabled={!source || busy}
          onClick={() => void tailor()}
          className="h-auto py-1.5"
        >
          <span className="flex items-center gap-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-action text-ink-on-dark">
              <MessageCircle aria-hidden className="size-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-14">{JOB_PAGE.tailor}</span>
              <span className="block truncate text-12 text-ink-muted">
                <Trans>Made for {role}</Trans>
              </span>
            </span>
          </span>
        </MenuItem>
      </MenuPopup>
    </Menu>
  )
}
