import { PRO_PERKS } from "../../domain/coach/plans.ts"
import { type Cta, PLANS, STAGE, stage } from "../product.ts"

export type CompareCell = { kind: "check" } | { kind: "dash" } | { kind: "text"; value: string }

export type IncludedIconName = "file-text" | "kanban" | "message-circle"

export type PricingPlan = {
  name: string
  kicker?: string
  audience: string
  price: string
  period: string
  cta: { label: string; to: Cta }
  note: string
  tone: "neutral" | "white"
  surface: "paper" | "mesh"
  lead?: string
  features: readonly string[]
}

export const COMPARE_LABEL = { check: "Included", dash: "Not included" } as const

export const PRICING_TITLE = "opencv. Pricing"

export const pricingContent = {
  header: {
    title: "Pricing",
    subhead: "Start free. Upgrade when you need more Coach.",
  },
  plans: {
    free: {
      name: PLANS.free.name,
      audience: "Try opencv with no card.",
      price: PLANS.free.price,
      period: PLANS.free.period,
      cta: { label: "Start free", to: "log-in" },
      note: "No credit card required",
      tone: "neutral",
      surface: "paper",
      features: [
        "A weekly Coach limit",
        "CVs and cover letters in Paper",
        "Every job on one board in Apply",
      ],
    },
    pro: {
      name: PLANS.pro.name,
      kicker: "For active search",
      audience: "For when you apply every week.",
      price: PLANS.pro.price,
      period: PLANS.pro.period,
      cta: { label: "Join the waitlist", to: "waitlist" },
      note: "Pro is full right now",
      tone: "white",
      surface: "mesh",
      lead: "Everything in Free, plus",
      features: PRO_PERKS,
    },
  } satisfies Record<keyof typeof PLANS, PricingPlan>,
  included: {
    title: "Every plan includes",
    items: [
      {
        icon: "file-text",
        title: "Paper",
        body: "Write and tailor CVs and letters.",
      },
      {
        icon: "kanban",
        title: "Apply",
        body: `Track every job from ${stage(STAGE.maybe)} to ${stage(STAGE.offer)}.`,
      },
      {
        icon: "message-circle",
        title: "Coach",
        body: "Ask Coach to tailor, prep or follow up.",
      },
    ],
  } satisfies {
    title: string
    items: readonly { icon: IncludedIconName; title: string; body: string }[]
  },
  compare: {
    title: "Compare plans",
    columns: [PLANS.free.name, PLANS.pro.name],
    blocks: [
      {
        label: "Coach",
        rows: [
          {
            feature: "Weekly Coach limit",
            free: { kind: "check" },
            pro: { kind: "text", value: "Higher" },
          },
        ],
      },
      {
        label: "Paper",
        rows: [
          { feature: "CVs and cover letters", free: { kind: "check" }, pro: { kind: "check" } },
          { feature: "Export to PDF and DOCX", free: { kind: "check" }, pro: { kind: "check" } },
        ],
      },
      {
        label: "Apply",
        rows: [
          { feature: "Every job on one board", free: { kind: "check" }, pro: { kind: "check" } },
          {
            feature: "Steps and interviews on each job",
            free: { kind: "check" },
            pro: { kind: "check" },
          },
        ],
      },
      {
        label: "Support",
        rows: [{ feature: "Help centre", free: { kind: "check" }, pro: { kind: "check" } }],
      },
    ],
  } satisfies {
    title: string
    columns: readonly [string, string]
    blocks: readonly {
      label: string
      rows: readonly { feature: string; free: CompareCell; pro: CompareCell }[]
    }[]
  },
  faq: {
    title: "Questions",
    items: [
      {
        q: "What happens when I reach my weekly limit?",
        a: "Coach is back Monday at 7:00, when your weekly limit resets. Paper and Apply keep working.",
      },
      {
        q: "How do I get Pro?",
        a: "Pro is full right now. Log in and join the waitlist from Settings, and we email you when a spot opens.",
      },
      {
        q: "Is my data used to train models?",
        a: "No. Your CVs, jobs and chats are never used to train models.",
      },
    ],
  },
} as const

export function pricingDescription(): string {
  const { free, pro } = pricingContent.plans
  return `${pricingContent.header.subhead} ${free.name} is ${free.price} a month. ${pro.name} is ${pro.price} a month.`
}
