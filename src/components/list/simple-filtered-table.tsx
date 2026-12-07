'use client'

import { CardLabels } from '@/components/table-cards'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { useTableFilter } from './table-filter'

type Cell = string | number | null
type Column = { id: string; label: string; type?: 'text' | 'number' | 'date' }
type Row = { id: string; values: Record<string, Cell> }

export function SimpleFilteredTable({ rows, columns }: { rows: Row[]; columns: Column[] }) {
  const { filtered, controls } = useTableFilter(
    rows,
    columns.map((column) => ({
      ...column,
      value: (row: Row) => row.values[column.id],
    })),
  )
  return (
    <div className="space-y-3">
      {controls}
      <div className="overflow-x-auto rounded-xl border">
        <table data-cards className="w-full text-left text-sm">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.id} className="p-3 font-medium">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr className="border-t" key={row.id}>
                {columns.map((column) => (
                  <td key={column.id} className="p-3">
                    {row.values[column.id] == null
                      ? '—'
                      : column.type === 'date'
                        ? formatDateVN(String(row.values[column.id]))
                        : column.type === 'number'
                          ? formatVND(Number(row.values[column.id]))
                          : row.values[column.id]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <CardLabels />
        {filtered.length === 0 && <p className="p-4 text-sm text-muted-foreground">Không có kết quả phù hợp bộ lọc.</p>}
      </div>
    </div>
  )
}
