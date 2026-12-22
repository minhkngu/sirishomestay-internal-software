'use client'

import { CardLabels } from '@/components/table-cards'
import Link from 'next/link'
import { HoverTip } from '@/components/ui/tooltip'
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
        <table data-cards className="w-full text-left text-[13px]">
          <thead className="border-b border-border/70">
            <tr>
              {['Mã', 'Cơ sở', 'Địa chỉ', 'Vị trí', 'Số phòng', ...(canManage ? ['Thao tác'] : [])].map((h) => (
                <th
                  key={h}
                  className={`whitespace-nowrap px-3.5 py-2.5 text-[13px] font-medium text-muted-foreground ${h === 'Thao tác' ? 'text-right lg:w-px' : h === 'Số phòng' ? 'text-right' : ''}`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {filtered.map((f) => (
              <tr key={f.id} className="transition-colors hover:bg-muted/30">
                <td className="w-20 px-3.5 py-3">
                  <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                    {f.code}
                  </span>
                </td>
                <td className="px-3.5 py-3 lg:whitespace-nowrap">
                  <Link
                    className="font-semibold text-primary underline-offset-2 hover:underline"
                    href={`/facilities/${f.id}`}
                  >
                    {f.name}
                  </Link>
                  {!f.isActive && (
                    <span className="ml-2 inline-flex h-5.5 items-center rounded-full border border-dashed px-2 text-xs leading-none font-medium whitespace-nowrap text-muted-foreground">
                      Ngừng sử dụng
                    </span>
                  )}
                </td>
                <td className="truncate px-3.5 py-3 text-muted-foreground lg:w-full lg:max-w-0" title={f.address}>
                  {f.address || '—'}
                </td>
                <td className="px-3.5 py-3">
                  <LocationCell locations={f.commonLocations ?? []} />
                </td>
                <td className="w-28 px-3.5 py-3 text-right tabular-nums">{f.roomCount}</td>
                {canManage && (
                  <td className="px-3.5 py-3 lg:w-px" data-wide>
                    <FacilityQuickActions facility={f} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <CardLabels />
      </div>
    </div>
  )
}

const SHOWN_LOCATIONS = 2

/** Vị trí chung của cơ sở: hiện vài mục đầu, rê chuột để xem đủ danh sách. */
function LocationCell({ locations }: { locations: string[] }) {
  if (locations.length === 0) return <span className="text-muted-foreground">—</span>
  const rest = locations.length - SHOWN_LOCATIONS
  return (
    <HoverTip
      content={
        <ul className="space-y-0.5 px-1.5 py-1">
          {locations.map((loc) => (
            <li key={loc}>{loc}</li>
          ))}
        </ul>
      }
    >
      <span className="inline-flex cursor-default flex-wrap items-center gap-1 whitespace-nowrap lg:flex-nowrap">
        {locations.slice(0, SHOWN_LOCATIONS).map((loc) => (
          <span
            key={loc}
            className="inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-muted h-5.5 px-2 text-xs leading-none font-medium"
          >
            {loc}
          </span>
        ))}
        {rest > 0 && <span className="text-xs text-muted-foreground">+{rest}</span>}
      </span>
    </HoverTip>
  )
}
