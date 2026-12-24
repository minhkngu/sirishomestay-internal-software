import Link from 'next/link'
import { CaretDownIcon as CaretDown } from '@phosphor-icons/react/ssr'
import { formatVND } from '@/domain/money'

export type RetainedTotal = {
  employeeId: string
  fullName: string
  total: number
  months: { month: string; amount: number }[]
}

/** Lương đang giữ của từng người, cộng mọi tháng; bấm một tháng để mở đúng tháng đó. */
export function RetainedSummary({ items }: { items: RetainedTotal[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Không có khoản lương nào đang giữ.</p>
  return (
    <details open className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <CaretDown className="size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-open:rotate-0" />
        <span className="min-w-0 flex-1 text-sm font-semibold">
          Đang giữ qua các tháng <span className="font-normal text-muted-foreground">· {items.length} người</span>
        </span>
        <strong className="shrink-0 text-base tabular-nums">
          {formatVND(items.reduce((sum, item) => sum + item.total, 0))} ₫
        </strong>
      </summary>
      <div className="divide-y border-t">
        {items.map((item) => (
          <div key={item.employeeId} className="space-y-2 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 font-medium">{item.fullName}</span>
              <span className="shrink-0 font-semibold tabular-nums">{formatVND(item.total)} ₫</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {item.months.map(({ month, amount }) => (
                <Link
                  prefetch={false}
                  key={month}
                  href={`/hr/payments?month=${month}`}
                  className="rounded-full border px-2.5 py-1 text-xs tabular-nums text-muted-foreground hover:bg-muted"
                >
                  Tháng {Number(month.slice(5))}/{month.slice(0, 4)} · {formatVND(amount)} ₫
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  )
}
