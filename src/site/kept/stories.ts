/**
 * A Story is a real person's account, shown only with their consent. It is `keep` once the
 * operator confirms the person is real and agreed to be shown; until then it is `unreviewed`,
 * and the site build fails on it.
 */
export type Story = {
  name: string
  role: string
  context?: string
  quote: string
  stats?: readonly { value: string; label: string }[]
  photo?: { src: string; width: number; height: number; alt: string }
  verdict: "keep" | "unreviewed"
}

/** Empty until a real person agrees to be shown. Nothing on the site shows or links to stories. */
export const STORIES: readonly Story[] = []
