import { cx } from "./cx.ts"

export type StampTone = "urgent" | "quiet" | "outlined" | "filled"

// Rings count something down (W5.3, W5.17); tags name an outcome (W5.13, W5.16).
const rings = {
  urgent: "border-2 border-urgent-line text-urgent",
  quiet: "border-2 border-stamp-line text-ink-muted",
} as const

const tags = {
  outlined: "h-7 border-[1.5px] border-stamp-line bg-card px-2.5 text-11 text-ink-muted",
  filled: "h-8 bg-stage-offer px-4 text-12 text-ink-on-dark",
} as const

export type StampProps = {
  tone: StampTone
  label: string
  value?: number | string
  unit?: string
  className?: string
}

export function Stamp({ tone, label, value, unit, className }: StampProps) {
  const spoken = [label, value, unit].filter((part) => part !== undefined).join(" ")
  if (tone === "outlined" || tone === "filled") {
    return (
      <div
        role="img"
        aria-label={spoken.toLowerCase()}
        className={cx(
          "flex w-fit shrink-0 -rotate-6 items-center rounded-6 leading-none font-bold tracking-[0.16em] uppercase shadow-raised",
          tags[tone],
          className,
        )}
      >
        {label}
      </div>
    )
  }
  return (
    <div
      role="img"
      aria-label={spoken.toLowerCase()}
      className={cx(
        "flex size-21 shrink-0 items-center justify-center rounded-full bg-card shadow-raised",
        rings[tone],
        className,
      )}
    >
      <div className="flex -rotate-8 flex-col items-center text-center leading-none">
        <span className="text-10 font-bold tracking-[0.06em] uppercase">{label}</span>
        {value !== undefined && <span className="text-24 leading-[0.85] font-bold">{value}</span>}
        {unit && <span className="text-10 font-bold tracking-[0.06em] uppercase">{unit}</span>}
      </div>
    </div>
  )
}
