import { MaintenanceSection } from '../../maintenance-section'
import { db } from '@/db/client'
import { orNotFound } from '@/lib/or-not-found'
import { ROOM_STATUS_LABELS, type RoomStatus } from '@/domain/room-status'
import { can, canViewTenantIdentity } from '@/domain/access'
import { getAccessContext } from '@/modules/platform'
import { getFacility, listAmenities } from '@/modules/facilities'
import { listRoomsWithStatus } from '@/modules/leasing'
import { RoomPanels, RoomMap } from '@/modules/facilities/ui'

export default async function FacilityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  const facility = await orNotFound(getFacility(db, ctx, id))
  const [rooms, amenities] = await Promise.all([
    listRoomsWithStatus(db, ctx, { facilityId: id, includeInactive: true }),
    can(ctx, 'facilities') ? listAmenities(db, ctx) : Promise.resolve([]),
  ])
  const live = rooms.filter((r) => r.isActive)
  const count = (s: RoomStatus) => live.filter((r) => r.status === s).length
  const occupied = count('occupied') + count('ending_soon') + count('occupied_with_next')
  const stats: [string, number][] = [
    ['Tổng phòng', live.length],
    [ROOM_STATUS_LABELS.occupied, occupied],
    [ROOM_STATUS_LABELS.vacant, count('vacant')],
    [ROOM_STATUS_LABELS.deposited, count('deposited')],
    [ROOM_STATUS_LABELS.ending_soon, count('ending_soon')],
  ]
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">
          {facility.name} <span className="text-sm text-muted-foreground">({facility.code})</span>
          {!facility.isActive && (
            <span className="ml-2 inline-flex h-5.5 items-center rounded-full border border-dashed px-2 text-xs leading-none font-medium whitespace-nowrap text-muted-foreground">
              Ngừng sử dụng
            </span>
          )}
        </h1>
        <p className="text-sm text-muted-foreground">{facility.address}</p>
        {(facility.commonLocations?.length ?? 0) > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Vị trí khu chung:</span>
            {facility.commonLocations.map((loc) => (
              <span
                key={loc}
                className="inline-flex items-center whitespace-nowrap rounded-full border border-border/80 bg-muted/50 h-5.5 px-2 text-xs leading-none font-medium text-foreground"
              >
                {loc}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stats.map(([label, n]) => (
          <div key={label} className="rounded-lg border bg-card p-3">
            <div className="text-2xl font-semibold">{n}</div>
            <div className="text-xs text-muted-foreground">{label}</div>
          </div>
        ))}
      </div>
      {can(ctx, 'facilities') && (
        <RoomPanels
          facilityId={id}
          facilities={[{ id, name: facility.name }]}
          rooms={rooms.map((r) => ({ facilityId: id, floor: r.floor }))}
          amenities={amenities.map((a) => ({ id: a.id, name: a.name }))}
        />
      )}
      <RoomMap
        rooms={rooms.map((r) => ({
          id: r.id,
          code: r.code,
          floor: r.floor,
          status: r.status,
          tenantName: canViewTenantIdentity(ctx, id) ? r.tenantName : null,
          monthlyRent: r.monthlyRent,
          depositBalance: r.depositBalance,
          leaseEndDate: r.leaseEndDate,
          isActive: r.isActive,
          roomType: r.roomType,
          areaM2: r.areaM2,
          beds: r.beds,
          capacity: r.capacity,
          listPrice: r.listPrice,
          ...(can(ctx, 'facilities') && {
            manage: {
              floor: r.floor,
              roomType: r.roomType,
              areaM2: r.areaM2,
              beds: r.beds,
              listPrice: r.listPrice,
              capacity: r.capacity,
            },
          }),
        }))}
      />
      <MaintenanceSection ctx={ctx} facilityId={id} />
    </div>
  )
}
