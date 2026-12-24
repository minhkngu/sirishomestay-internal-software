import { formatVND } from '@/domain/money'
import { ROOM_STATUS_LABELS } from '@/domain/room-status'
import { cn } from '@/lib/utils'

export function StatStrip({
  occupied,
  deposited,
  vacant,
  overdueDebt,
  showDebt,
}: {
  occupied: number
  deposited: number
  vacant: number
  overdueDebt: number
  showDebt: boolean
}) {
  const stats = [
    { label: ROOM_STATUS_LABELS.occupied, value: String(occupied) },
    { label: ROOM_STATUS_LABELS.deposited, value: String(deposited) },
    { label: ROOM_STATUS_LABELS.vacant, value: String(vacant) },
    ...(showDebt
      ? [
          {
            label: 'Công nợ quá hạn',
            value: formatVND(overdueDebt),
            tone: overdueDebt > 0 ? 'text-destructive' : undefined,
          },
        ]
      : []),
  ]

  return (
    <dl
      className={`grid grid-cols-3 overflow-hidden rounded-2xl border border-border/80 bg-card ${
        showDebt ? 'md:grid-cols-4' : ''
      }`}
    >
      {stats.map((s, i) => (
        <div
          key={s.label}
          className={cn(
            'px-3 py-2.5 md:px-5 md:py-4',
            i > 0 && i < 3 && 'border-l border-border/70',
            // Công nợ: điện thoại nằm một hàng riêng, nhãn trái số phải.
            i === 3 &&
              'col-span-3 flex items-baseline justify-between border-t border-border/70 md:col-span-1 md:block md:border-t-0 md:border-l',
          )}
        >
          <dt className="text-[13px] font-medium text-muted-foreground">{s.label}</dt>
          <dd
            className={cn(
              'text-xl font-semibold tracking-tight tabular-nums md:mt-1.5 md:text-2xl',
              s.tone ?? 'text-foreground',
            )}
          >
            {s.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
