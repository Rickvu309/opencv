import { createFileRoute, notFound } from "@tanstack/react-router"
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Ellipsis,
  History,
  Link,
  Pin,
  Plus,
  Share,
  Trash2,
  X,
} from "lucide-react"
import type { ReactNode } from "react"
import { Button, IconButton } from "../ui/button.tsx"
import { Chip } from "../ui/chip.tsx"
import { ConfirmDialog } from "../ui/dialog.tsx"
import { Sheet, SheetClose, SheetPopup, SheetTrigger } from "../ui/sheet.tsx"
import { Input } from "../ui/input.tsx"
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSubmenu,
  MenuSubmenuTrigger,
  MenuTrigger,
} from "../ui/menu.tsx"
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover.tsx"
import { Progress } from "../ui/progress.tsx"
import { Select } from "../ui/select.tsx"
import { Stamp } from "../ui/stamp.tsx"
import { Switch } from "../ui/switch.tsx"
import { toast } from "../ui/toast.tsx"
import { Tooltip, TooltipProvider } from "../ui/tooltip.tsx"

const KIT_ENABLED = import.meta.env.DEV || import.meta.env.VITE_DEV_KIT === "1"

export const Route = createFileRoute("/dev/kit")({
  beforeLoad: () => {
    if (!KIT_ENABLED) throw notFound()
  },
  component: KIT_ENABLED ? Kit : () => null,
})

const STAGES = ["Not now", "Maybe?", "Applied", "Interview", "Offer", "Closed"]
const VI_SAMPLE = "Nguyễn Thị Thuỳ Linh, Đại học Bách khoa"
const TYPE_SIZES = [
  "text-10",
  "text-11",
  "text-12",
  "text-13",
  "text-14",
  "text-15",
  "text-18",
  "text-24",
  "text-26",
  "text-28",
  "text-34",
]
const SWATCHES = [
  "bg-surface",
  "bg-panel",
  "bg-card",
  "bg-editor",
  "bg-chip",
  "bg-field",
  "bg-selected",
  "bg-line",
  "bg-line-strong",
  "bg-ink",
  "bg-ink-body",
  "bg-ink-secondary",
  "bg-ink-meta",
  "bg-ink-muted",
  "bg-action",
  "bg-stage-maybe",
  "bg-stage-applied",
  "bg-stage-interview",
  "bg-stage-offer",
  "bg-urgent",
  "bg-urgent-line",
  "bg-error",
  "bg-inserted",
  "bg-focus",
]
const CVS = [
  { value: "junior-marketing", label: "Junior Marketing CV" },
  { value: "product-intern", label: "Product Intern CV" },
  { value: "business-analyst", label: "Business Analyst CV" },
]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-14 border border-line bg-card p-5 shadow-card">
      <h2 className="mb-4 text-13 font-semibold text-ink-meta uppercase">{title}</h2>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </section>
  )
}

function Kit() {
  return (
    <TooltipProvider>
      <main className="mx-auto flex max-w-[1120px] flex-col gap-4 px-6 py-8">
        <h1 className="text-24 font-semibold">Kit</h1>

        <Section title="Buttons">
          <Button variant="accent" size="lg">
            Continue with email
          </Button>
          <Button variant="accent">New</Button>
          <Button variant="accent" size="sm">
            Upgrade now
          </Button>
          <Button variant="dark">
            Add a job <kbd className="font-sans text-ink-on-dark/70">N</kbd>
          </Button>
          <Button variant="dark" size="sm">
            Delete
          </Button>
          <Button variant="outline">Cancel</Button>
          <Button variant="outline" size="sm">
            Open CV
          </Button>
          <Button variant="text">Not now</Button>
          <Button variant="text" size="sm">
            Undo
          </Button>
          <Button variant="accent" disabled>
            Send
          </Button>
          <Button variant="dark" disabled>
            Delete account
          </Button>
          <Button variant="outline" disabled>
            Export
          </Button>
          <Button variant="text" disabled>
            Clear
          </Button>
          <button
            type="button"
            aria-label="Send"
            className="inline-flex size-8 items-center justify-center rounded-full bg-linear-to-r from-accent-from via-accent-via to-accent-to text-action shadow-accent"
          >
            <ArrowUp aria-hidden className="size-4" />
          </button>
        </Section>

        <Section title="Icon buttons and tooltips">
          <Tooltip label="Share">
            <IconButton label="Share" icon={<Share aria-hidden className="size-4" />} />
          </Tooltip>
          <Tooltip label="History" shortcut="H">
            <IconButton label="History" icon={<History aria-hidden className="size-4" />} />
          </Tooltip>
          <Tooltip label="Close">
            <IconButton label="Close" icon={<X aria-hidden className="size-4" />} />
          </Tooltip>
          <IconButton label="More" icon={<Ellipsis aria-hidden className="size-4" />} disabled />
        </Section>

        <Section title="Inputs and select">
          <Input size="lg" placeholder="name@example.com" aria-label="Email" className="w-72" />
          <Input placeholder="Marketing intern" aria-label="Role" className="w-56" />
          <Input
            size="sm"
            defaultValue="lumiere.vn/careers"
            aria-label="Job link"
            className="w-56"
          />
          <Input placeholder="Brand intern" aria-label="Role" aria-invalid className="w-56" />
          <Input defaultValue="Linh Nguyen" aria-label="Full name" disabled className="w-56" />
          <Select options={CVS} aria-label="CV you sent" placeholder="Choose a CV" />
          <Select options={CVS} defaultValue="junior-marketing" aria-label="CV" />
          <Select options={CVS} aria-label="CV, disabled" disabled />
        </Section>

        <Section title="Menu">
          <Menu>
            <MenuTrigger
              render={
                <IconButton label="Job menu" icon={<Ellipsis aria-hidden className="size-4" />} />
              }
            />
            <MenuPopup>
              <MenuItem icon={<ArrowUpRight aria-hidden />} shortcut="↵">
                Open
              </MenuItem>
              <MenuSubmenu>
                <MenuSubmenuTrigger icon={<ArrowRight aria-hidden />}>Move to</MenuSubmenuTrigger>
                <MenuPopup side="right" align="start">
                  {STAGES.map((stage) => (
                    <MenuItem key={stage}>{stage}</MenuItem>
                  ))}
                </MenuPopup>
              </MenuSubmenu>
              <MenuItem icon={<Pin aria-hidden />}>Pin to bottom bar</MenuItem>
              <MenuItem icon={<Link aria-hidden />}>Copy link</MenuItem>
              <MenuSeparator />
              <MenuItem>Not now</MenuItem>
              <MenuItem icon={<Trash2 aria-hidden />}>Delete</MenuItem>
              <MenuItem disabled>Archive</MenuItem>
            </MenuPopup>
          </Menu>
        </Section>

        <Section title="Dialog">
          <ConfirmDialog
            trigger={<Button variant="dark">Delete job</Button>}
            title="Delete this job?"
            description="Marketing intern at Lumière, its steps and notes will be gone. Your CV stays in Paper."
            confirmLabel="Delete"
            onConfirm={() => toast("Job deleted")}
          />
        </Section>

        <Section title="Sheet">
          <Sheet>
            <SheetTrigger render={<Button variant="outline">Move to</Button>} />
            <SheetPopup title="Move to">
              {STAGES.map((stage) => (
                <SheetClose
                  key={stage}
                  className="flex h-11 w-full items-center rounded-10 px-3 text-left text-15 font-medium text-ink-secondary active:bg-pressed"
                >
                  {stage}
                </SheetClose>
              ))}
            </SheetPopup>
          </Sheet>
        </Section>

        <Section title="Toast">
          <Button
            onClick={() =>
              toast("Moved to Closed", {
                action: { label: "Undo", onClick: () => toast("Moved back to Maybe?") },
              })
            }
          >
            Show toast
          </Button>
        </Section>

        <Section title="Popover">
          <Popover>
            <PopoverTrigger render={<Button variant="outline">Usage</Button>} />
            <PopoverPopup className="w-64">
              <PopoverTitle>This week</PopoverTitle>
              <Progress value={38} label="Coach" className="mt-3" />
            </PopoverPopup>
          </Popover>
        </Section>

        <Section title="Switch and progress">
          <Switch aria-label="Email" />
          <Switch aria-label="Browser" defaultChecked />
          <Switch aria-label="Disabled" disabled />
          <Progress value={38} label="Weekly Coach use" className="w-72" />
          <Progress value={100} label="Full" className="w-72" />
        </Section>

        <Section title="Stamps">
          <Stamp tone="urgent" label="Closes in" value={3} unit="days" />
          <Stamp tone="quiet" label="Quiet for" value={9} unit="days" />
          <Stamp tone="urgent" label="Reply in" value={7} unit="days" />
          <Stamp tone="outlined" label="Closed" />
          <Stamp tone="filled" label="Offer" />
        </Section>

        <Section title="Chips">
          <Chip active onClick={() => {}}>
            Deadline soon
          </Chip>
          <Chip caret onClick={() => {}}>
            Company
          </Chip>
          <Chip onClick={() => {}}>Needs a CV</Chip>
          <Chip onClick={() => {}}>Quiet 7+ days</Chip>
          <Chip icon={<Plus aria-hidden className="size-3.5" />}>Junior Marketing CV</Chip>
        </Section>

        <section className="rounded-14 border border-line bg-card p-5 shadow-card">
          <h2 className="mb-4 text-13 font-semibold text-ink-meta uppercase">Type</h2>
          <div className="flex flex-col gap-2">
            {TYPE_SIZES.map((size) => (
              <p key={size} lang="vi" className={`${size} text-ink`}>
                <span className="mr-3 inline-block w-16 text-12 text-ink-muted">{size}</span>
                {VI_SAMPLE}
              </p>
            ))}
          </div>
        </section>

        <section className="rounded-14 border border-line bg-card p-5 shadow-card">
          <h2 className="mb-4 text-13 font-semibold text-ink-meta uppercase">Colors</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
            {SWATCHES.map((swatch) => (
              <div key={swatch} className="text-12 text-ink-secondary">
                <div className={`mb-1 h-10 rounded-8 border border-line ${swatch}`} />
                {swatch.slice(3)}
              </div>
            ))}
          </div>
        </section>
      </main>
    </TooltipProvider>
  )
}
