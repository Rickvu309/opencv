import { Fragment, type ReactNode, useLayoutEffect } from "react"
import { useReveal } from "./use-on-screen.ts"

// Delays are set through CSSOM after the script runs, because a `style` attribute in the
// prerendered HTML would need `unsafe-inline` in the CSP.
function setDelay(element: Element, ms: number) {
  if (element instanceof HTMLElement) element.style.setProperty("--landing-delay", `${ms}ms`)
}

export function RevealText({
  text,
  delay = 0,
  stagger = 45,
}: {
  text: string
  delay?: number
  stagger?: number
}) {
  const [ref, state] = useReveal<HTMLSpanElement>()

  useLayoutEffect(() => {
    ref.current?.querySelectorAll(".rv-w").forEach((word, i) => setDelay(word, delay + i * stagger))
  }, [ref, delay, stagger])

  return (
    <span ref={ref} data-reveal={state}>
      {text.split("\n").map((line, l) => (
        <Fragment key={line}>
          {l > 0 && (
            <>
              {" "}
              <br />
            </>
          )}
          {line.split(/(\s+)/).map((token, t) =>
            /^\s*$/.test(token) ? (
              token
            ) : (
              <span key={`${t}-${token}`} className="rv-w">
                {token}
              </span>
            ),
          )}
        </Fragment>
      ))}
    </span>
  )
}

export function Reveal({
  delay = 0,
  className,
  children,
}: {
  delay?: number
  className?: string
  children?: ReactNode
}) {
  const [ref, state] = useReveal<HTMLDivElement>()

  useLayoutEffect(() => {
    if (ref.current) setDelay(ref.current, delay)
  }, [ref, delay])

  return (
    <div ref={ref} data-reveal={state} className={["rv-b", className].filter(Boolean).join(" ")}>
      {children}
    </div>
  )
}
