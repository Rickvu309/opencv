import { useCallback, useMemo, useState } from "react"

export const STAGES = ["not_now", "maybe", "applied", "interview", "offer", "closed"] as const
export type Stage = (typeof STAGES)[number]
export const LABEL: Record<Stage, string> = {
  not_now: "Not now",
  maybe: "Maybe",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  closed: "Closed",
}
export const COLOR: Record<Stage, string> = {
  not_now: "#8a8f98",
  maybe: "#5e6ad2",
  applied: "#2f80ed",
  interview: "#f2994a",
  offer: "#27ae60",
  closed: "#eb5757",
}

export type Job = { id: string; title: string; company: string; city: string; salary: string; days: number }

const TITLES = ["Frontend Engineer", "Product Designer", "Data Analyst", "Backend Engineer", "QA Lead", "Mobile Developer", "Growth Marketer", "DevOps Engineer"]
const COMPANIES = ["MoMo", "VNG", "Tiki", "Shopee", "Grab", "FPT Software", "Axon Active", "KMS", "Zalo", "VinAI"]
const CITIES = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Remote"]

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function makeJobs(n: number): { jobs: Job[]; stages: Record<string, Stage> } {
  const r = rng(20261130)
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]
  const jobs: Job[] = []
  const stages: Record<string, Stage> = {}
  for (let i = 0; i < n; i++) {
    const id = `j${String(i).padStart(3, "0")}`
    jobs.push({
      id,
      title: pick(TITLES),
      company: pick(COMPANIES),
      city: pick(CITIES),
      salary: `${15 + Math.floor(r() * 50)}–${70 + Math.floor(r() * 30)} tr ₫`,
      days: Math.floor(r() * 40),
    })
    stages[id] = STAGES[i % STAGES.length]
  }
  return { jobs, stages }
}

export function useBoard(n: number) {
  const seed = useMemo(() => makeJobs(n), [n])
  const [stages, setStages] = useState(seed.stages)
  const move = useCallback((id: string, to: Stage) => {
    setStages((s) => (s[id] === to ? s : { ...s, [id]: to }))
  }, [])
  const byStage = useMemo(() => {
    const out = Object.fromEntries(STAGES.map((s) => [s, [] as Job[]])) as Record<Stage, Job[]>
    for (const j of seed.jobs) out[stages[j.id]].push(j)
    return out
  }, [seed, stages])
  ;(window as any).__g2stages = stages
  return { byStage, move }
}

export type BoardProps = { cards: number; collapsed: Stage[] }
