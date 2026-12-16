'use client'

import { useMemo, useState } from 'react'
import {
  SquaresFourIcon as LayoutGrid,
  ListIcon as List,
  MagnifyingGlassIcon as Search,
} from '@phosphor-icons/react/ssr'
import { EmptyState } from '@/components/list/empty-state'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter } from '@/components/list/room-filter'
import { matchesPlace, useFacilitySelection, useRoomSelection } from '@/components/list/use-list-params'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { withFloorOptions } from '../domain/room-floors'
import { hasTenant, vacancySummary } from '../domain/room-occupancy'
import { RoomCell, type CellRoom } from './room-cell'
import { RoomManageTable } from './room-manage-table'

export type GridRoom = CellRoom & { facilityId: string; floor: string | null }

const byFloor = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true })

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'occupied', label: 'Có khách' },
  { value: 'deposited', label: 'Đã cọc' },
  { value: 'vacant', label: 'Phòng trống' },
  { value: 'inactive', label: 'Ngừng sử dụng' },
]

const LEGEND = [
  { value: 'occupied', label: 'Có khách', swatch: 'border-emerald-300 bg-emerald-50' },
  { value: 'deposited', label: 'Đã cọc', swatch: 'border-sky-300 bg-sky-50' },
  { value: 'vacant', label: 'Không có khách', swatch: 'border-input bg-muted' },
  { value: 'inactive', label: 'Ngừng sử dụng', swatch: 'border-dashed border-input bg-muted/70' },
]

export function RoomGrid({ rooms, facilities }: { rooms: GridRoom[]; facilities: { id: string; name: string }[] }) {
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selected = useFacilitySelection(allowed)
  const selectedRooms = useRoomSelection(useMemo(() => rooms.map((r) => r.id), [rooms]))
  const facilityNames = useMemo(() => Object.fromEntries(facilities.map((f) => [f.id, f.name])), [facilities])

  const prepared = useMemo(() => withFloorOptions(rooms), [rooms])
  const scoped = useMemo(
    () => prepared.filter((r) => matchesPlace(selected, selectedRooms, { facilityId: r.facilityId, roomId: r.id })),
    [prepared, selected, selectedRooms],
  )
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('vi')
    return scoped.filter((r) => {
      const isActive = r.isActive !== false
      if (statusFilter === 'inactive' && isActive) return false
      if (statusFilter === 'occupied' && (!isActive || !hasTenant(r.status))) return false
      if (statusFilter === 'deposited' && (!isActive || r.status !== 'deposited')) return false
      if (statusFilter === 'vacant' && (!isActive || r.status !== 'vacant')) return false
      if (!q) return true
      return [r.code, r.floor, r.manage?.roomType, r.tenantName, facilityNames[r.facilityId]].some((part) =>
        part?.toLocaleLowerCase('vi').includes(q),
      )
    })
  }, [scoped, query, statusFilter, facilityNames])

  const { vacant, total } = vacancySummary(scoped.filter((r) => r.isActive !== false))
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const r of scoped) {
      const key = r.isActive === false ? 'inactive' : hasTenant(r.status) ? 'occupied' : r.status
      c[key] = (c[key] ?? 0) + 1
    }
    return c
  }, [scoped])
  const groups = facilities
    .map((f) => ({ facility: f, rooms: shown.filter((r) => r.facilityId === f.id) }))
    .filter((g) => g.rooms.length > 0)

  const sortedTableRooms = useMemo(
    () =>
      [...shown].sort((a, b) => {
        const facCmp = (facilityNames[a.facilityId] ?? '').localeCompare(facilityNames[b.facilityId] ?? '', 'vi')
        if (facCmp !== 0) return facCmp
        const flCmp = byFloor(a.floor ?? '—', b.floor ?? '—')
        if (flCmp !== 0) return flCmp
        return byFloor(a.code, b.code)
      }),
    [shown, facilityNames],
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 max-md:contents">
          <div className="relative min-w-52 flex-1 max-md:order-1 max-md:min-w-0 sm:w-60 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm phòng, tầng, khách…"
              className="h-9 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-[13px] text-foreground outline-none transition-[border-color,background-color] placeholder:text-muted-foreground/80 focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </div>
          <div data-filters className="contents max-md:order-3">
            <FacilityFilter rooms={rooms} facilities={facilities} />
            <RoomFilter
              rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
              facilities={facilities}
            />
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value ?? 'all')}
              items={STATUS_OPTIONS}
            >
              <SelectTrigger aria-label="Trạng thái phòng" className="min-w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start">
                {STATUS_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div
          className="inline-flex h-9 items-center rounded-lg border border-input bg-muted/60 p-0.5 text-xs max-md:order-2 max-md:h-11 max-md:rounded-xl"
          role="group"
          aria-label="Chế độ xem phòng"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
            className={cn(
              'inline-flex h-7.5 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors',
              viewMode === 'grid' ? 'bg-card text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <LayoutGrid className="size-3.5" />
            <span className="max-md:sr-only">Sơ đồ</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'table'}
            onClick={() => setViewMode('table')}
            className={cn(
              'inline-flex h-7.5 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors',
              viewMode === 'table' ? 'bg-card text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <List className="size-3.5" />
            <span className="max-md:sr-only">Quản lý nhanh</span>
          </button>
        </div>
      </div>

      {/* Điện thoại: chú thích màu nằm một hàng vuốt ngang. */}
      <div className="flex flex-wrap items-center gap-3 max-md:flex-nowrap max-md:gap-2 max-md:overflow-x-auto max-md:[scrollbar-width:none]">
        <span className="shrink-0 rounded-full border bg-card px-3 py-1 text-xs font-medium">
          <strong className="tabular-nums">{vacant}</strong> phòng trống / <span className="tabular-nums">{total}</span>{' '}
          phòng
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground max-md:shrink-0 max-md:flex-nowrap">
          {LEGEND.map((l) => {
            const on = statusFilter === l.value
            return (
              <button
                key={l.value}
                type="button"
                aria-pressed={on}
                onClick={() => setStatusFilter(on ? 'all' : l.value)}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-2.5 py-1 whitespace-nowrap transition-colors',
                  on ? 'border-primary bg-primary/10 text-primary' : 'border-transparent hover:bg-muted/60',
                )}
              >
                <span className={cn('size-3 rounded border', l.swatch)} />
                {l.label}
                <span className="tabular-nums">{counts[l.value] ?? 0}</span>
              </button>
            )
          })}
        </span>
      </div>

      {viewMode === 'table' ? (
        <RoomManageTable rooms={sortedTableRooms} facilityNames={facilityNames} />
      ) : groups.length === 0 ? (
        <EmptyState title="Chưa có phòng phù hợp." />
      ) : (
        groups.map(({ facility, rooms: list }) => {
          const floors = [...new Set(list.map((r) => r.floor ?? '—'))].sort(byFloor)
          return (
            <section key={facility.id} className="space-y-2">
              <h2 className="flex items-baseline gap-2 text-sm font-semibold">
                {facility.name}
                <span className="text-xs font-normal text-muted-foreground">
                  {list.filter((r) => r.status === 'vacant' && r.isActive !== false).length} trống / {list.length} phòng
                </span>
              </h2>
              {floors.map((fl) => (
                <div key={fl} className="gap-3 space-y-1 md:flex md:space-y-0">
                  <div className="text-xs font-medium text-muted-foreground md:w-14 md:shrink-0 md:pt-2.5">
                    Tầng {fl}
                  </div>
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                    {list
                      .filter((r) => (r.floor ?? '—') === fl)
                      .sort((a, b) => byFloor(a.code, b.code))
                      .map((r) => (
                        <RoomCell key={r.id} room={r} />
                      ))}
                  </div>
                </div>
              ))}
            </section>
          )
        })
      )}
    </div>
  )
}
