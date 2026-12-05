'use client'

import Link from 'next/link'
import { useTableFilter } from '@/components/list/table-filter'
import type { BankAccount } from '@/domain/types'
import { FacilityQuickActions } from './facility-quick-actions'

export type FacilityRow = {
  id: string
  code: string
  name: string
  address: string
  roomCount: number
  isActive: boolean
  bankAccount?: BankAccount | null
  commonLocations?: string[]
}

export function FacilityList({ facilities, canManage = false }: { facilities: FacilityRow[]; canManage?: boolean }) {
  const { filtered, controls, active } = useTableFilter(facilities, [
    { id: 'code', label: 'Mã', value: (row) => row.code },
    { id: 'name', label: 'Tên', value: (row) => row.name },
    { id: 'address', label: 'Địa chỉ', value: (row) => row.address },
    { id: 'rooms', label: 'Số phòng', type: 'number', value: (row) => row.roomCount },
    { id: 'status', label: 'Trạng thái', value: (row) => (row.isActive ? 'Đang sử dụng' : 'Ngừng sử dụng') },
  ])
  if (facilities.length === 0) return <p className="text-sm text-muted-foreground">Chưa có cơ sở nào.</p>
  return (
    <div className="space-y-3">
      {controls}
      {active && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">Không có kết quả phù hợp bộ lọc.</p>
      )}
      <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-border/70">
            <tr>
              {['Mã', 'Tên', 'Địa chỉ', 'Số phòng', ...(canManage ? ['Thao tác'] : [])].map((h) => (
                <th
                  key={h}
                  className={`px-3.5 py-2.5 text-[13px] font-medium text-muted-foreground ${h === 'Thao tác' ? 'text-right' : ''}`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {filtered.map((f) => (
              <tr key={f.id} className="transition-colors hover:bg-muted/30">
                <td className="p-3 text-muted-foreground">{f.code}</td>
                <td className="p-3">
                  <Link
                    className="font-semibold text-primary underline-offset-2 hover:underline"
                    href={`/facilities/${f.id}`}
                  >
                    {f.name}
                  </Link>
                  {!f.isActive && (
                    <span className="ml-2 rounded-full border border-dashed px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      Ngừng sử dụng
                    </span>
                  )}
                </td>
                <td className="p-3 text-muted-foreground">{f.address || '—'}</td>
                <td className="p-3 tabular-nums">{f.roomCount}</td>
                {canManage && (
                  <td className="p-3">
                    <FacilityQuickActions facility={f} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
