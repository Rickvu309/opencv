import { Trans } from "@lingui/react/macro"
import type { ReactNode } from "react"
import photo from "../../ui/photos/working-kounotori-unsplash.jpg"

/** The opencv mark, Quadrant: a square frame with a quarter disc rising from one corner. Never redraw or recolor it. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <rect x="3.2" y="3.2" width="17.6" height="17.6" stroke="currentColor" strokeWidth="2.4" />
      <path d="M2 22H16A14 14 0 0 0 2 8Z" fill="currentColor" />
    </svg>
  )
}

export function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="shrink-0">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  )
}

/** W1's frame: the form column on the left and the photo stage on the right. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-card pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:grid-cols-2">
      <div className="flex min-w-0 flex-col px-4 py-6 sm:px-10 sm:py-8">
        <header className="flex items-center gap-2 text-15 font-semibold text-action">
          <Mark />
          <Trans>opencv</Trans>
        </header>
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-[360px] max-w-full">
            {children}
            <p className="mt-8 text-12 text-ink-muted">
              <Trans>By continuing, you agree to the </Trans>
              <a
                href="/terms"
                className="py-1 whitespace-nowrap text-ink-secondary underline underline-offset-2 hover:text-ink"
              >
                <Trans>Terms of Service</Trans>
              </a>
              <Trans> and </Trans>
              <a
                href="/privacy"
                className="py-1 whitespace-nowrap text-ink-secondary underline underline-offset-2 hover:text-ink"
              >
                <Trans>Privacy Policy</Trans>
              </a>
              .
            </p>
          </div>
        </main>
      </div>
      <aside className="hidden p-3 lg:block">
        <div className="relative h-full overflow-hidden rounded-[20px] bg-action">
          <img src={photo} alt="" className="absolute inset-0 size-full object-cover" />
          <div className="absolute inset-0 bg-linear-to-b from-black/80 to-transparent to-45%" />
          <p className="absolute top-10 right-10 left-10 text-[30px] leading-tight font-semibold text-white">
            <Trans>Write your CV with a coach.</Trans>
            <br />
            <span className="text-white/60">
              <Trans>Track every application.</Trans>
            </span>
          </p>
        </div>
      </aside>
    </div>
  )
}

export function AuthTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="flex flex-wrap items-center gap-x-2 text-28 font-semibold text-action">
      {children}
    </h1>
  )
}

export function ErrorRow({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-4 flex items-center gap-1.5 text-14 text-error">
      {children}
    </p>
  )
}
