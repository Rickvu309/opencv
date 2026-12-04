import type { StageTone } from "../../../domain/apply/stages.ts"

/** Each stage tone's classes, written out whole so Tailwind finds them. */
export const TONES: Record<
  StageTone,
  { readonly text: string; readonly dot: string; readonly tint: string }
> = {
  neutral: {
    text: "text-stage-neutral",
    dot: "bg-stage-neutral",
    tint: "from-stage-neutral-tint",
  },
  purple: {
    text: "text-stage-maybe",
    dot: "bg-stage-maybe-dot",
    tint: "from-stage-maybe-tint",
  },
  blue: {
    text: "text-stage-applied",
    dot: "bg-stage-applied-dot",
    tint: "from-stage-applied-tint",
  },
  teal: {
    text: "text-stage-interview",
    dot: "bg-stage-interview-dot",
    tint: "from-stage-interview-tint",
  },
  green: {
    text: "text-stage-offer",
    dot: "bg-stage-offer-dot",
    tint: "from-stage-offer-tint",
  },
}
