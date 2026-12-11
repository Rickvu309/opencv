import { t } from "@lingui/core/macro"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import type { TemplateId } from "../../../domain/paper/templates.ts"
import { templateLabel } from "../../i18n/paper.ts"
import { usePersonCache, usePersonQuery } from "../../lib/person-query.ts"
import { useCommand } from "../../lib/use-command.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { Button } from "../../ui/button.tsx"
import { toast } from "../../ui/toast.tsx"
import { PAPERS } from "./library.tsx"
import { PaperThumbnail } from "./paper-card.tsx"

type TemplatePreview = { readonly id: TemplateId; readonly page: string }

function templateHint(id: TemplateId): string {
  if (id === "modern") return t`A bolder name and section titles. Good for product and design.`
  if (id === "compact") return t`Tighter spacing, so more fits on one page.`
  return t`Clean lines that every recruiter reads fast.`
}

/** The three Templates on one sample CV. Use starts a new CV in that Template beside a chat. */
export function TemplatesPage({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const cache = usePersonCache(userId)
  const create = useCommand("paper.create", { userId: userId as UserId })
  const [busy, setBusy] = useState<TemplateId | null>(null)
  const templates = usePersonQuery(
    userId,
    ["templates"],
    async (request) => {
      const res = await request("/api/templates")
      if (!res.ok) throw new Error(`/api/templates ${res.status}`)
      return ((await res.json()) as { templates: TemplatePreview[] }).templates
    },
    { staleTime: Number.POSITIVE_INFINITY },
  )

  const use = async (template: TemplateId) => {
    setBusy(template)
    try {
      const made = await create.send({ kind: "cv", title: t`New CV`, template })
      const { paperId } = made.result as { paperId: string }
      await cache.invalidate(PAPERS)
      void navigate({ to: "/cvs/$id", params: { id: paperId } })
    } catch {
      toast(t`Couldn't make a new CV. Try again.`)
      setBusy(null)
    }
  }

  return (
    <MainPanel title={t`Templates`}>
      {templates.isError ? (
        <PanelEmpty>{t`Templates didn't load. Reload the page to try again.`}</PanelEmpty>
      ) : (
        <ul
          aria-label={t`Templates`}
          className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-8 gap-y-10 px-8 py-8 max-sm:grid-cols-2 max-sm:gap-x-4 max-sm:gap-y-7 max-sm:px-4"
        >
          {(templates.data ?? []).map((template) => (
            <li key={template.id} className="flex flex-col gap-3">
              <PaperThumbnail html={template.page} />
              <div className="flex flex-col gap-1">
                <h2 className="text-15 font-semibold text-ink">{templateLabel(template.id)}</h2>
                <p className="text-13 text-ink-meta">{templateHint(template.id)}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={busy !== null}
                onClick={() => void use(template.id)}
                aria-label={t`Use ${templateLabel(template.id)}`}
              >
                {t`Use template`}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </MainPanel>
  )
}
