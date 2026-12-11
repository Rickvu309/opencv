import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useNavigate } from "@tanstack/react-router"
import { Ellipsis, FileText, MessageCircle, Plus, X } from "lucide-react"
import { useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import type { ProjectItemKind } from "../../../domain/project/project.ts"
import { usePersonCache } from "../../lib/person-query.ts"
import { useCommand } from "../../lib/use-command.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { HrefLink } from "../../shell/nav-item.tsx"
import { Button, IconButton, buttonClass } from "../../ui/button.tsx"
import {
  Dialog,
  DialogActions,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog.tsx"
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSubmenu,
  MenuSubmenuTrigger,
  MenuTrigger,
} from "../../ui/menu.tsx"
import { toast } from "../../ui/toast.tsx"
import { useChats } from "../coach/api.ts"
import { usePapers } from "../paper/library.tsx"
import { PROJECTS, type ProjectItemView, useProjects } from "./api.ts"
import { ProjectNameDialog } from "./project-name-dialog.tsx"

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const

/** One Project: its CVs and chats, Add, Rename and Delete. */
export function ProjectPage({ userId, projectId }: { userId: string; projectId: string }) {
  const navigate = useNavigate()
  const cache = usePersonCache(userId)
  const projects = useProjects(userId)
  const papers = usePapers(userId as UserId)
  const chats = useChats()
  const toggle = useCommand("project.toggle_item", { userId: userId as UserId })
  const rename = useCommand("project.rename", { userId: userId as UserId })
  const remove = useCommand("project.delete", { userId: userId as UserId })
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const project = projects.data?.find((p) => p.id === projectId)

  const settle = async (sent: Promise<unknown>) => {
    try {
      await sent
    } catch {
      toast(t`Couldn't save that change. Try again.`)
    }
    await cache.invalidate(PROJECTS)
  }
  const set = (kind: ProjectItemKind, id: string, on: boolean) =>
    void settle(toggle.send({ projectId, item: { kind, id }, on }))

  if (projects.isPending) return <MainPanel title="">{null}</MainPanel>
  if (!project) {
    return (
      <MainPanel title={t`Project`}>
        <PanelEmpty>
          <Trans>This project isn't here. It may have been deleted.</Trans>
        </PanelEmpty>
      </MainPanel>
    )
  }

  const held = new Set(project.items.map((i) => i.id))
  const cvs = project.items.filter((i) => i.kind === "paper")
  const talks = project.items.filter((i) => i.kind === "chat")
  const freeCvs = (papers.data ?? []).filter((p) => !held.has(p.id))
  const freeChats = (chats.data ?? []).filter((c) => !held.has(c.id))

  const add = (
    <Menu>
      <MenuTrigger className={buttonClass("outline", "sm")}>
        <Plus {...ICON} size={14} />
        <Trans>Add</Trans>
      </MenuTrigger>
      <MenuPopup side="bottom" align="end" className="w-60">
        <MenuSubmenu>
          <MenuSubmenuTrigger icon={<FileText {...ICON} />}>{t`Add a CV`}</MenuSubmenuTrigger>
          <MenuPopup className="max-h-80 w-64 overflow-y-auto">
            {freeCvs.length === 0 ? (
              <p className="px-2 py-1.5 text-13 text-ink-muted">{t`Every CV is in this project.`}</p>
            ) : (
              freeCvs.map((p) => (
                <MenuItem key={p.id} onClick={() => set("paper", p.id, true)}>
                  <span className="truncate">{p.title}</span>
                </MenuItem>
              ))
            )}
          </MenuPopup>
        </MenuSubmenu>
        <MenuSubmenu>
          <MenuSubmenuTrigger icon={<MessageCircle {...ICON} />}>
            {t`Add a chat`}
          </MenuSubmenuTrigger>
          <MenuPopup className="max-h-80 w-64 overflow-y-auto">
            {freeChats.length === 0 ? (
              <p className="px-2 py-1.5 text-13 text-ink-muted">{t`No other chats yet.`}</p>
            ) : (
              freeChats.map((c) => (
                <MenuItem key={c.id} onClick={() => set("chat", c.id, true)}>
                  <span className="truncate">{c.title}</span>
                </MenuItem>
              ))
            )}
          </MenuPopup>
        </MenuSubmenu>
      </MenuPopup>
    </Menu>
  )

  return (
    <MainPanel
      title={project.name}
      actions={
        <>
          {project.items.length > 0 && add}
          <Menu>
            <MenuTrigger
              render={<IconButton label={t`Project actions`} icon={<Ellipsis {...ICON} />} />}
            />
            <MenuPopup side="bottom" align="end" className="w-48">
              <MenuItem onClick={() => setRenaming(true)}>{t`Rename`}</MenuItem>
              <MenuItem onClick={() => setDeleting(true)}>{t`Delete project`}</MenuItem>
            </MenuPopup>
          </Menu>
        </>
      }
    >
      {project.items.length === 0 ? (
        <PanelEmpty>
          <span className="flex flex-col items-center gap-3">
            <Trans>Keep the CVs and chats for one goal together. Add one to start.</Trans>
            {add}
          </span>
        </PanelEmpty>
      ) : (
        <div className="mx-auto flex w-[720px] max-w-full flex-col gap-8 px-6 py-8 max-sm:px-4">
          <ItemList label={t`CVs`} items={cvs} onRemove={(id) => set("paper", id, false)} />
          <ItemList label={t`Chats`} items={talks} onRemove={(id) => set("chat", id, false)} />
        </div>
      )}
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogPopup>
          <DialogTitle>{t`Delete this project?`}</DialogTitle>
          <DialogDescription>{t`Its CVs and chats stay in My CVs and Chats.`}</DialogDescription>
          <DialogActions>
            <Button variant="outline" onClick={() => setDeleting(false)}>
              {t`Cancel`}
            </Button>
            <Button
              variant="dark"
              onClick={() => {
                setDeleting(false)
                void settle(remove.send({ projectId })).then(() => navigate({ to: "/home" }))
              }}
            >
              {t`Delete`}
            </Button>
          </DialogActions>
        </DialogPopup>
      </Dialog>
      <ProjectNameDialog
        open={renaming}
        title={t`Rename project`}
        initial={project.name}
        action={t`Save`}
        onClose={() => setRenaming(false)}
        onSave={(name) => {
          setRenaming(false)
          void settle(rename.send({ projectId, name }))
        }}
      />
    </MainPanel>
  )
}

function ItemList({
  label,
  items,
  onRemove,
}: {
  label: string
  items: readonly ProjectItemView[]
  onRemove: (id: string) => void
}) {
  if (items.length === 0) return null
  return (
    <section aria-label={label} className="flex flex-col gap-1.5">
      <h2 className="px-1 text-12 font-medium text-ink-muted">{label}</h2>
      <ul className="overflow-hidden rounded-12 border border-line">
        {items.map((item) => {
          const Icon = item.kind === "paper" ? FileText : MessageCircle
          const href = item.kind === "paper" ? `/cvs/${item.id}` : `/chats/${item.id}`
          return (
            <li
              key={item.id}
              className="group flex items-center border-b border-rule last:border-b-0"
            >
              <HrefLink
                href={href}
                className="flex h-12 min-w-0 flex-1 items-center gap-3 px-4 text-14 text-ink transition-colors duration-150 ease-micro hover:bg-panel"
              >
                <Icon {...ICON} className="shrink-0 text-ink-meta" />
                <span className="truncate">{item.title}</span>
              </HrefLink>
              <IconButton
                label={t`Remove ${item.title} from this project`}
                icon={<X {...ICON} size={14} />}
                onClick={() => onRemove(item.id)}
                className="mr-2"
              />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
