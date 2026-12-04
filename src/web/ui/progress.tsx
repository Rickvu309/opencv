import { Progress as BaseProgress } from "@base-ui/react/progress"

export type ProgressProps = {
  value: number
  label: string
  className?: string
}

export function Progress({ value, label, className }: ProgressProps) {
  return (
    <BaseProgress.Root value={value} className={className}>
      <div className="mb-1.5 flex justify-between text-13">
        <BaseProgress.Label className="text-ink-secondary">{label}</BaseProgress.Label>
        <BaseProgress.Value className="font-medium text-ink" />
      </div>
      <BaseProgress.Track className="h-1.5 overflow-hidden rounded-full bg-track">
        <BaseProgress.Indicator className="h-full rounded-full bg-action transition-[width] duration-280 ease-panel motion-reduce:transition-none" />
      </BaseProgress.Track>
    </BaseProgress.Root>
  )
}
