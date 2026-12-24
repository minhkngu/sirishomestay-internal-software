import Link from 'next/link'
import { CaretLeftIcon as ChevronLeft, CaretRightIcon as ChevronRight } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { addMonths, todayVN } from '@/domain/dates'

/** `‹ Tháng M/YYYY ›` và "Hôm nay"; giữ các tham số khác trên URL. */
export function MonthSwitcher({
  month,
  basePath,
  params,
  compact = true,
}: {
  month: string
  basePath: string
  params?: Record<string, string>
  /** Kiểu thanh công cụ: nút phẳng cao 32px. */
  compact?: boolean
}) {
  const href = (value: string) => `${basePath}?${new URLSearchParams({ ...params, month: value })}`
  const shift = (delta: number) => addMonths(`${month}-01`, delta).slice(0, 7)
  const [year, number] = month.split('-').map(Number)
  const arrow = compact
    ? buttonVariants({ variant: 'ghost', size: 'icon-sm' })
    : buttonVariants({ variant: 'outline', size: 'icon' })
  return (
    <div className="flex items-center gap-1.5">
      <Link prefetch={false} href={href(shift(-1))} className={arrow} aria-label="Tháng trước">
        <ChevronLeft />
      </Link>
      <strong className="min-w-28 text-center text-sm font-semibold tabular-nums">
        Tháng {number}/{year}
      </strong>
      <Link prefetch={false} href={href(shift(1))} className={arrow} aria-label="Tháng sau">
        <ChevronRight />
      </Link>
      <Link
        prefetch={false}
        href={href(todayVN().slice(0, 7))}
        className={buttonVariants({ variant: 'outline', size: compact ? 'sm' : 'default' })}
      >
        Hôm nay
      </Link>
    </div>
  )
}
