import { notFound } from 'next/navigation'
import { can, canView } from '@/domain/access'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { getAccessContext } from '@/modules/platform'
import { listFacilities, countRoomsByFacility } from '@/modules/facilities'
import { listRoomsWithStatus } from '@/modules/leasing'
import { NewFacilityButton, FacilityList } from '@/modules/facilities/ui'

export default async function FacilitiesPage() {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'facilities')) notFound()
  const facs = await listFacilities(db, ctx, { includeInactive: true })
  const [counts, rooms] = await Promise.all([
    countRoomsByFacility(
      db,
      facs.map((f) => f.id),
    ),
    // Thanh lấp đầy chỉ hiện cho người được xem trạng thái phòng.
    canView(ctx, 'rooms') ? listRoomsWithStatus(db, ctx, {}) : Promise.resolve([]),
  ])
  const occupancy = (facilityId: string) => {
    const list = rooms.filter((r) => r.facilityId === facilityId)
    if (!list.length) return null
    return {
      occupied: list.filter((r) => r.status === 'occupied' || r.status === 'occupied_with_next').length,
      ending: list.filter((r) => r.status === 'ending_soon').length,
      deposited: list.filter((r) => r.status === 'deposited').length,
      vacant: list.filter((r) => r.status === 'vacant').length,
    }
  }
  return (
    <div className="space-y-5">
      <PageHeader title="Cơ sở" action={can(ctx, 'facilities') ? <NewFacilityButton /> : null} />
      <FacilityList
        canManage={can(ctx, 'facilities')}
        facilities={facs.map((f) => ({
          id: f.id,
          code: f.code,
          name: f.name,
          address: f.address,
          roomCount: counts.get(f.id) ?? 0,
          occupancy: occupancy(f.id),
          isActive: f.isActive,
          bankAccount: f.bankAccount ?? null,
          commonLocations: f.commonLocations ?? [],
        }))}
      />
    </div>
  )
}
