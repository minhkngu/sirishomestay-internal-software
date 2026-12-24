'use client'

import { useMemo } from 'react'
import { FacilityFilter } from '@/components/list/facility-filter'
import { useTableFilter } from '@/components/list/table-filter'
import { displayName } from '../domain/tenant-name'
import { Pager } from '@/components/list/pager'
import { RoomFilter, type RoomFilterRoom } from '@/components/list/room-filter'
import {
  setListParams,
  useFacilitySelection,
  useListParam,
  usePager,
  useRoomSelection,
} from '@/components/list/use-list-params'
import { matchesTenantQuery } from '@/domain/list-filters'
import { TENANT_KIND_SHORT_LABELS } from '@/domain/tenant-kind'
import type { Tenant } from '../server/tenants/service'
import { TenantListMenu } from './tenant-list-menu'
import { TenantSearch } from './tenant-search'
import { TenantTable, type TenantRoom } from './tenant-table'

export function TenantList({
  tenants,
  facilities,
  visaWarningDays,
  rooms,
  roomsByTenant,
  depositsByTenant = {},
  deleteFacilityIds,
  canDeleteGlobal,
  archiveFacilityIds,
  canArchiveGlobal,
  reviewCount = 0,
  canReview = false,
}: {
  tenants: Tenant[]
  facilities: { id: string; name: string }[]
  visaWarningDays: number
  rooms: RoomFilterRoom[]
  roomsByTenant: Record<string, TenantRoom[]>
  depositsByTenant?: Record<string, TenantRoom[]>
  deleteFacilityIds: string[]
  canDeleteGlobal: boolean
  /** Cơ sở người xem được sửa hồ sơ khách (được Lưu trữ / Khôi phục). */
  archiveFacilityIds: string[]
  canArchiveGlobal: boolean
  /** Số mục Cần đối chiếu đang mở trong phạm vi người xem. */
  reviewCount?: number
  canReview?: boolean
}) {
  const q = useListParam('q') ?? ''
  const showArchived = useListParam('archived') === '1'
  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selected = useFacilitySelection(allowed)
  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms])
  const selectedRooms = useRoomSelection(roomIds)
  const names = useMemo(() => Object.fromEntries(facilities.map((f) => [f.id, f.name])), [facilities])

  const scoped = useMemo(
    () =>
      tenants.filter((t) => {
        // Cọc chờ tính riêng, không tự là đang ở
        const activeRooms = roomsByTenant[t.id] ?? []
        const depositRooms = depositsByTenant[t.id] ?? []
        if (showArchived !== !!t.archivedAt) return false
        if (
          selected.length > 0 &&
          !selected.includes(t.homeFacilityId ?? '') &&
          !activeRooms.some((r) => selected.includes(r.facilityId)) &&
          !depositRooms.some((r) => selected.includes(r.facilityId))
        )
          return false
        if (
          selectedRooms.length > 0 &&
          ![...activeRooms, ...depositRooms].some((r) => r.id && selectedRooms.includes(r.id))
        )
          return false
        return matchesTenantQuery(t.searchText ?? '', q)
      }),
    [tenants, roomsByTenant, depositsByTenant, q, showArchived, selected, selectedRooms],
  )
  const { filtered, controls, filterKey } = useTableFilter(scoped, [
    { id: 'name', label: 'Tên khách', value: (row) => displayName(row) },
    { id: 'phone', label: 'Điện thoại', value: (row) => row.phone },
    { id: 'kind', label: 'Loại khách', value: (row) => TENANT_KIND_SHORT_LABELS[row.kind] },
    {
      id: 'stay',
      label: 'Tình trạng ở',
      value: (row) => ((roomsByTenant[row.id] ?? []).length > 0 ? 'Đang ở' : 'Chưa ở'),
    },
    { id: 'nationality', label: 'Quốc tịch', value: (row) => row.nationality },
    { id: 'visa', label: 'Hạn visa', type: 'date', value: (row) => row.visaExpiry },
    { id: 'profile', label: 'Hồ sơ', value: (row) => (row.profileStatus === 'needs_info' ? 'Cần bổ sung' : 'Đủ') },
  ])
  const { pageRows, pager } = usePager(
    filtered,
    'tenants',
    `${q}|${showArchived}|${selected.join(',')}|${selectedRooms.join(',')}|${filterKey}`,
  )

  return (
    <>
      <TenantSearch
        leading={
          <>
            <FacilityFilter rooms={rooms} facilities={facilities} />
            <RoomFilter rooms={rooms} facilities={facilities} />
          </>
        }
        trailing={
          <>
            {controls}
            <TenantListMenu reviewCount={reviewCount} canReview={canReview} />
          </>
        }
      />
      {showArchived && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card px-3 py-2 text-[13px] text-muted-foreground">
          Đang xem khách đã lưu trữ.
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={() => setListParams({ archived: null })}
          >
            Quay lại danh sách đang dùng
          </button>
        </div>
      )}
      <TenantTable
        tenants={pageRows}
        facilityNames={names}
        visaWarningDays={visaWarningDays}
        roomsByTenant={roomsByTenant}
        depositsByTenant={depositsByTenant}
        deleteFacilityIds={deleteFacilityIds}
        canDeleteGlobal={canDeleteGlobal}
        archiveFacilityIds={archiveFacilityIds}
        canArchiveGlobal={canArchiveGlobal}
      />
      <Pager {...pager} />
    </>
  )
}
