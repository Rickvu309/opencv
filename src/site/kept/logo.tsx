export function OpenCvMark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      className={["site-mark", className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <rect x="3.2" y="3.2" width="17.6" height="17.6" stroke="currentColor" strokeWidth="2.4" />
      <path d="M2 22H16A14 14 0 0 0 2 8Z" fill="currentColor" />
    </svg>
  )
}

export function OpenCvLogo({
  withWordmark = false,
  size = "md",
}: {
  withWordmark?: boolean
  size?: "sm" | "md"
}) {
  return (
    <span className="site-logo" data-size={size}>
      <OpenCvMark />
      {withWordmark ? (
        <span className="site-wordmark">opencv</span>
      ) : (
        <span className="sr-only">opencv</span>
      )}
    </span>
  )
}
