'use client'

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
  /** Số phòng theo trạng thái; không có khi người xem không được xem phòng. */
  occupancy?: { occupied: number; ending: number; deposited: number; vacant: number } | null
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
      {/* Mỗi cơ sở là một thẻ: nhìn thanh màu là biết toà đang đầy hay trống. */}
      <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {filtered.map((f) => (
          <li key={f.id} className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link
                    prefetch={false}
                    className="text-lg leading-tight font-bold underline-offset-2 hover:text-primary hover:underline"
                    href={`/facilities/${f.id}`}
                  >
                    {f.name}
                  </Link>
                  <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                    {f.code}
                  </span>
                  {!f.isActive && (
                    <span className="inline-flex h-5.5 items-center rounded-full border border-dashed px-2 text-xs leading-none font-medium whitespace-nowrap text-muted-foreground">
                      Ngừng sử dụng
                    </span>
                  )}
                </h2>
                <p className="mt-1 text-[13px] text-muted-foreground">{f.address || '—'}</p>
              </div>
              <p className="shrink-0 text-right">
                <span className="block text-2xl leading-none font-bold tabular-nums">{f.roomCount}</span>
                <span className="text-xs text-muted-foreground">phòng</span>
              </p>
            </div>
            {f.occupancy && <OccupancyBar {...f.occupancy} />}
            {(canManage || (f.commonLocations?.length ?? 0) > 0) && (
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/60 pt-3">
                <LocationCell locations={f.commonLocations ?? []} />
                {canManage && (
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <FacilityQuickActions facility={f} />
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Thanh lấp đầy và chú thích: cùng bộ màu với ô phòng ở trang Phòng. */
function OccupancyBar({ occupied, ending, deposited, vacant }: NonNullable<FacilityRow['occupancy']>) {
  const parts = [
    { label: 'đang ở', n: occupied, color: 'bg-emerald-400' },
    { label: 'sắp trả', n: ending, color: 'bg-amber-400' },
    { label: 'đã cọc', n: deposited, color: 'bg-sky-400' },
    { label: 'trống', n: vacant, color: 'bg-muted-foreground/25' },
  ].filter((part) => part.n > 0)
  return (
    <div className="space-y-2">
      <div aria-hidden className="flex h-2 gap-px overflow-hidden rounded-full bg-muted">
        {parts.map((part) => (
          <span key={part.label} className={part.color} style={{ flexGrow: part.n }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2 rounded-full ${part.color}`} />
            <strong className="font-semibold text-foreground tabular-nums">{part.n}</strong> {part.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

const SHOWN_LOCATIONS = 2

/** Vị trí chung của cơ sở: hiện vài mục đầu, rê chuột để xem đủ danh sách. */
function LocationCell({ locations }: { locations: string[] }) {
  if (locations.length === 0) return null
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
