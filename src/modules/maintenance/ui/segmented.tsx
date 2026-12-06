'use client'

import { cn } from '@/lib/utils'

/** Nút phân đoạn: chọn một trong vài lựa chọn ngắn. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  ariaLabel: string
}) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1.5" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'min-h-9 rounded-lg border px-2 py-1 text-sm leading-tight font-medium focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
            value === o.value ? 'border-primary bg-primary/10 text-primary' : 'border-border/80 hover:bg-muted/50',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
