import { cn } from '@/lib/utils'

const DOT: Record<string, string> = { housekeeping: 'bg-primary', customer_service: 'bg-amber-500' }

/** Tên khối bộ phận trong bảng nhân sự: chấm màu, tên, số người. */
export function DepartmentHeading({ group, label, count }: { group: string; label: string; count: number }) {
  return (
    <span className="flex items-center gap-2 font-semibold">
      <span aria-hidden className={cn('size-2.5 rounded-full', DOT[group] ?? 'bg-muted-foreground')} />
      {label}
      <span className="text-xs font-normal text-muted-foreground">{count} người</span>
    </span>
  )
}
