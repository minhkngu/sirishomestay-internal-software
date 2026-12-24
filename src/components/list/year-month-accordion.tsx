import Link from 'next/link'
import type { ReactNode } from 'react'
import { CaretDownIcon as ChevronDown, CaretRightIcon as ChevronRight } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { todayVN } from '@/domain/dates'
import { cn } from '@/lib/utils'

/**
 * Lọc theo năm, mỗi tháng là một dòng thu gọn; bấm để mở tháng đó ngay trong trang (đường dẫn `?month=`),
 * bấm lại để thu gọn. Chỉ tháng đang mở được tính, các tháng khác chỉ là nhãn.
 */
export function YearMonthAccordion({
  basePath,
  month,
  year: selectedYear,
  fromYear,
  children,
}: {
  basePath: string
  /** Tháng đang mở (YYYY-MM), hoặc null khi đã thu gọn hết. */
  month: string | null
  /** Năm đang lọc; bỏ trống thì lấy theo tháng đang mở, hoặc năm nay. */
  year?: number
  /** Năm sớm nhất được chọn (mặc định: 2 năm trước năm hiện tại). */
  fromYear?: number
  /** Nội dung của tháng đang mở. */
  children: ReactNode
}) {
  const today = todayVN()
  const thisYear = Number(today.slice(0, 4))
  const year = selectedYear ?? (month ? Number(month.slice(0, 4)) : thisYear)
  const first = Math.min(fromYear ?? thisYear - 2, year)
  const years = Array.from({ length: Math.max(thisYear, year) - first + 1 }, (_, i) => Math.max(thisYear, year) - i)
  // Chỉ liệt kê tháng đã tới; năm hiện tại dừng ở tháng này.
  const last = year === thisYear ? Number(today.slice(5, 7)) : 12
  const months = Array.from({ length: last }, (_, i) => last - i)
  const yearHref = (value: number) => `${basePath}?month=${value}-${value === thisYear ? today.slice(5, 7) : '12'}`
  return (
    <div className="space-y-3">
      <nav data-tabrow aria-label="Chọn năm" className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm text-muted-foreground max-md:hidden">Năm</span>
        {years.map((value) => (
          <Link
            prefetch={false}
            key={value}
            href={yearHref(value)}
            scroll={false}
            aria-current={value === year ? 'true' : undefined}
            className={cn(
              buttonVariants({ variant: value === year ? 'default' : 'outline', size: 'sm' }),
              'tabular-nums',
            )}
          >
            {value}
          </Link>
        ))}
      </nav>
      <ul className="space-y-2">
        {months.map((value) => {
          const key = `${year}-${String(value).padStart(2, '0')}`
          const open = key === month
          return (
            <li key={key} className="overflow-hidden rounded-2xl border border-border/80 bg-card">
              <Link
                prefetch={false}
                href={open ? `${basePath}?year=${year}` : `${basePath}?month=${key}`}
                scroll={false}
                aria-expanded={open}
                className="flex items-center gap-2 px-4 py-3 text-sm font-medium hover:bg-muted/50"
              >
                {open ? (
                  <ChevronDown className="size-4" aria-hidden />
                ) : (
                  <ChevronRight className="size-4" aria-hidden />
                )}
                Tháng {value}/{year}
                {key === today.slice(0, 7) && (
                  <span className="text-xs font-normal text-muted-foreground">Tháng này</span>
                )}
              </Link>
              {open && <div className="space-y-4 border-t border-border/60 p-4">{children}</div>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
