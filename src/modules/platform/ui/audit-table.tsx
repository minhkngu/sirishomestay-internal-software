'use client'

import { CardLabels } from '@/components/table-cards'
import { Pager } from '@/components/list/pager'
import { usePager } from '@/components/list/use-list-params'
import { useTableFilter } from '@/components/list/table-filter'

type AuditRow = {
  id: string
  time: string
  day: string
  actor: string
  action: string
  entity: string
  operation: string
}

export function AuditTable({ rows }: { rows: AuditRow[] }) {
  const { filtered, controls, filterKey } = useTableFilter(rows, [
    { id: 'day', label: 'Ngày', type: 'date', value: (row) => row.day },
    { id: 'actor', label: 'Người thực hiện', value: (row) => row.actor },
    { id: 'action', label: 'Thao tác', value: (row) => row.action },
    { id: 'entity', label: 'Đối tượng', value: (row) => row.entity },
  ])
  const { pageRows, pager } = usePager(filtered, 'audit', filterKey)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {controls}
        <span className="text-xs text-muted-foreground">Lọc trong toàn bộ nhật ký thuộc phạm vi được xem.</span>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
        <table data-cards className="w-full text-[13px]">
          <thead className="border-b border-border/70 text-left">
            <tr>
              {['Thời gian', 'Người thực hiện', 'Thao tác', 'Đối tượng', 'Mã thao tác'].map((label) => (
                <th key={label} className="px-3.5 py-2.5 font-medium text-muted-foreground">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {pageRows.map((row) => (
              <tr key={row.id} className="hover:bg-muted/30">
                <td data-m="aside" className="px-3.5 py-2.5 whitespace-nowrap tabular-nums">
                  {row.time}
                </td>
                <td data-m="title" className="px-3.5 py-2.5">
                  {row.actor}
                </td>
                <td data-m="line" className="px-3.5 py-2.5">
                  {row.action}
                </td>
                <td data-m="meta" className="px-3.5 py-2.5 text-muted-foreground">
                  {row.entity}
                </td>
                <td data-m="meta" className="px-3.5 py-2.5 font-mono text-muted-foreground">
                  {row.operation}
                </td>
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={5} className="p-4 text-center text-muted-foreground">
                  Không có thao tác phù hợp.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <CardLabels />
      </div>
      <Pager {...pager} />
    </div>
  )
}
