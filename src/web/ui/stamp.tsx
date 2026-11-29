import { cx } from "./cx.ts"

export type StampTone = "urgent" | "quiet" | "closed" | "offer"

const tones: Record<StampTone, string> = {
  urgent: "border-[1.5px] border-urgent-line bg-card text-urgent",
  quiet: "border border-line-strong bg-card text-ink-muted",
  closed: "-rotate-12 border-[1.5px] border-stage-neutral bg-card text-stage-neutral",
  offer: "bg-stage-offer text-ink-on-dark",
}

export type StampProps = {
  tone: StampTone
  label: string
  value?: number | string
  unit?: string
  className?: string
}

export function Stamp({ tone, label, value, unit, className }: StampProps) {
  const spoken = [label, value, unit].filter((part) => part !== undefined).join(" ")
  return (
    <div
      role="img"
      aria-label={spoken.toLowerCase()}
      className={cx(
        "flex size-18 shrink-0 flex-col items-center justify-center rounded-full text-center leading-none",
        tones[tone],
        className,
      )}
    >
      <span className="text-8 font-bold tracking-wide uppercase">{label}</span>
      {value !== undefined && <span className="mt-0.5 text-24 font-bold">{value}</span>}
      {unit && <span className="mt-0.5 text-8 font-bold tracking-wide uppercase">{unit}</span>}
    </div>
  )
}
