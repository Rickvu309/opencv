export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ")
}

export type WithClassName<P> = Omit<P, "className"> & { className?: string }
