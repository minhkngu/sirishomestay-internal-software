import type { ReactNode } from 'react'

/**
 * Đầu trang chung: tiêu đề và dòng mô tả bên trái, thao tác chính (một nút đặc) bên phải.
 * Thứ tự cả trang: PageHeader, dải tổng quan, tab, bộ lọc, bảng (docs/front-end-design.md).
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && <p className="text-[13px] text-muted-foreground max-md:hidden">{description}</p>}
      </div>
      {actions && (
        <div data-actions className="flex shrink-0 items-center gap-2">
          {actions}
        </div>
      )}
    </div>
  )
}
