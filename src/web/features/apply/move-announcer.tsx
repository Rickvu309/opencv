import { useCallback, useState } from "react"

/**
 * One polite live region for the board. Each move says "Marketing intern moved to Applied."
 * A repeat of the same sentence still reads, because the region's text node is replaced.
 */
export function useMoveAnnouncer() {
  const [said, setSaid] = useState({ text: "", n: 0 })
  const announce = useCallback((text: string) => setSaid((s) => ({ text, n: s.n + 1 })), [])
  const region = (
    <div role="status" aria-live="polite" aria-atomic className="sr-only">
      <span key={said.n}>{said.text}</span>
    </div>
  )
  return { announce, region }
}
