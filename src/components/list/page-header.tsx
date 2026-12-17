import type { ReactNode } from 'react'
import { AddMenu } from '@/components/add-menu'

export function PageHeader({
  title,
  action,
  addMenu,
}: {
  title: string
  action?: ReactNode
  /** Điện thoại gom các nút vào một dấu + (chỉ dùng cho việc thêm mới, ghi mới). */
  addMenu?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
      <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
      {action &&
        (addMenu ? (
          <AddMenu>{action}</AddMenu>
        ) : (
          <div data-actions className="flex flex-wrap items-center gap-2">
            {action}
          </div>
        ))}
    </div>
  )
}
