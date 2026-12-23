'use client'

import { useMemo } from 'react'
import { FacilityFilter } from '@/components/list/facility-filter'
import { useTableFilter } from '@/components/list/table-filter'
import { displayName } from '../domain/tenant-name'
import { Pager } from '@/components/list/pager'
import { RoomFilter, type RoomFilterRoom } from '@/components/list/room-filter'
import { useFacilitySelection, useListParam, usePager, useRoomSelection } from '@/components/list/use-list-params'
import { matchesTenantQuery } from '@/domain/list-filters'
import type { Tenant } from '../server/tenants/service'
import { TenantSearch } from './tenant-search'
import { TenantTable } from './tenant-table'

export function TenantList({
  tenants,
  facilities,
  visaWarningDays,
  rooms,
  roomsByTenant,
  depositsByTenant = {},
  deleteFacilityIds,
  canDeleteGlobal,
}: {
  tenants: Tenant[]
  facilities: { id: string; name: string }[]
  visaWarningDays: number
  rooms: RoomFilterRoom[]
  roomsByTenant: Record<string, { id?: string; code: string; facilityId: string }[]>
  depositsByTenant?: Record<string, { id?: string; code: string; facilityId: string }[]>
  deleteFacilityIds: string[]
  canDeleteGlobal: boolean
}) {
  const q = useListParam('q') ?? ''
  const rawKind = useListParam('kind') ?? ''
  const kind = ['foreign', 'vietnamese', 'company'].includes(rawKind) ? rawKind : ''
  const rawStay = useListParam('stay') ?? ''
  const stay = ['staying', 'not_staying'].includes(rawStay) ? rawStay : ''
  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selected = useFacilitySelection(allowed)
  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms])
  const selectedRooms = useRoomSelection(roomIds)
  const names = useMemo(() => Object.fromEntries(facilities.map((f) => [f.id, f.name])), [facilities])

  const scoped = useMemo(
    () =>
      tenants.filter((t) => {
        const activeRooms = roomsByTenant[t.id] ?? []
        const depositRooms = depositsByTenant[t.id] ?? []
        if (kind && t.kind !== kind) return false
        if (stay === 'staying' && activeRooms.length === 0) return false
        if (stay === 'not_staying' && activeRooms.length > 0) return false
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
        return matchesTenantQuery(t.searchText, q)
      }),
    [tenants, roomsByTenant, depositsByTenant, q, kind, stay, selected, selectedRooms],
  )
  const { filtered, controls, filterKey } = useTableFilter(scoped, [
    { id: 'name', label: 'Tên khách', value: (row) => displayName(row) },
    { id: 'phone', label: 'Điện thoại', value: (row) => row.phone },
    { id: 'nationality', label: 'Quốc tịch', value: (row) => row.nationality },
    { id: 'visa', label: 'Hạn visa', type: 'date', value: (row) => row.visaExpiry },
    { id: 'profile', label: 'Hồ sơ', value: (row) => (row.profileStatus === 'needs_info' ? 'Cần bổ sung' : 'Đủ') },
  ])
  const { pageRows, pager } = usePager(
    filtered,
    'tenants',
    `${q}|${kind}|${stay}|${selected.join(',')}|${selectedRooms.join(',')}|${filterKey}`,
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
        trailing={controls}
      />
      <TenantTable
        tenants={pageRows}
        facilityNames={names}
        visaWarningDays={visaWarningDays}
        roomsByTenant={roomsByTenant}
        depositsByTenant={depositsByTenant}
        deleteFacilityIds={deleteFacilityIds}
        canDeleteGlobal={canDeleteGlobal}
      />
      <Pager {...pager} />
    </>
  )
}
