import applyBoard720 from "../../figures/apply-board-720.webp"
import applyBoard1440 from "../../figures/apply-board-1440.webp"
import coach720 from "../../figures/coach-720.webp"
import coach1440 from "../../figures/coach-1440.webp"
import paper720 from "../../figures/paper-720.webp"
import paper1440 from "../../figures/paper-1440.webp"
import { LANDING_FIGURE_LABELS, type LandingFigureId } from "../landing-copy.ts"

// Static exports of the Brilliant boards W5.3, W4.1 and W2.8. The old animated figures drew
// the old product, so they were not ported.
const BOARDS: Record<LandingFigureId, readonly [string, string]> = {
  "apply-board": [applyBoard720, applyBoard1440],
  paper: [paper720, paper1440],
  coach: [coach720, coach1440],
}

export function BoardFigure({ id, eager = false }: { id: LandingFigureId; eager?: boolean }) {
  const [small, large] = BOARDS[id]
  return (
    <img
      src={large}
      srcSet={`${small} 720w, ${large} 1440w`}
      sizes="(min-width: 90rem) 1440px, 100vw"
      width={1440}
      height={900}
      alt={LANDING_FIGURE_LABELS[id]}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      decoding="async"
      className="landing-screen landing-board"
    />
  )
}
