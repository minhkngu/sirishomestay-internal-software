import { cn } from '@/lib/utils'

/** Dải tổng quan của trang danh sách: một khung chia ô, 2 cột trên điện thoại, 4 cột trên desktop. */
export function SummaryStrip({ items }: { items: { label: string; value: string; unit?: string; detail?: string }[] }) {
  return (
    <dl
      data-stats
      className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border/80 bg-border/50 lg:grid-cols-4"
    >
      {items.map((item) => (
        <div key={item.label} className="bg-card px-4 py-3">
          <dt className="text-[13px] text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">
            {item.value}
            {item.unit && <span className="ml-1 text-sm font-normal text-muted-foreground">{item.unit}</span>}
          </dd>
          {item.detail && <dd className="mt-1 text-xs text-muted-foreground tabular-nums">{item.detail}</dd>}
        </div>
      ))}
      {/* Giữ nền ô trống khi số mục không lấp đủ hàng (2 cột trên điện thoại, 4 trên desktop). */}
      {items.length % 4 !== 0 && (
        <div
          aria-hidden
          className={cn(
            'bg-card',
            items.length % 2 === 0 && 'hidden lg:block',
            items.length % 4 === 3 ? 'lg:col-span-1' : items.length % 4 === 2 ? 'lg:col-span-2' : 'lg:col-span-3',
          )}
        />
      )}
    </dl>
  )
}
