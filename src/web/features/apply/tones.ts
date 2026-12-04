import type { StageTone } from "../../../domain/apply/stages.ts"

/** Each stage tone's classes, written out whole so Tailwind finds them. */
export const TONES: Record<
  StageTone,
  {
    readonly text: string
    readonly dot: string
    readonly tint: string
    readonly soft: string
    readonly fill: string
  }
> = {
  neutral: {
    text: "text-stage-neutral",
    dot: "bg-stage-neutral",
    tint: "from-stage-neutral-tint",
    soft: "bg-stage-neutral-tint",
    fill: "bg-stage-neutral",
  },
  purple: {
    text: "text-stage-maybe",
    dot: "bg-stage-maybe-dot",
    tint: "from-stage-maybe-tint",
    soft: "bg-stage-maybe-tint",
    fill: "bg-stage-maybe",
  },
  blue: {
    text: "text-stage-applied",
    dot: "bg-stage-applied-dot",
    tint: "from-stage-applied-tint",
    soft: "bg-stage-applied-tint",
    fill: "bg-stage-applied",
  },
  teal: {
    text: "text-stage-interview",
    dot: "bg-stage-interview-dot",
    tint: "from-stage-interview-tint",
    soft: "bg-stage-interview-tint",
    fill: "bg-stage-interview",
  },
  green: {
    text: "text-stage-offer",
    dot: "bg-stage-offer-dot",
    tint: "from-stage-offer-tint",
    soft: "bg-stage-offer-tint",
    fill: "bg-stage-offer",
  },
}
