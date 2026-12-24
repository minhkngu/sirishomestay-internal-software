import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCan, canView } from '@/domain/access'
import { listContacts } from '@/modules/contacts'
import { IncidentForm } from '@/modules/leasing/ui'
import { listAssignees, listIncidents, getRoomDetail } from '@/modules/leasing'
import { listAssets } from '@/modules/assets'
import { getAccessContext } from '@/modules/platform'
import { listFacilities, listRooms } from '@/modules/facilities'
import { formatDateVN, dayVN } from '@/domain/dates'
import { INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import type { IncidentStatus } from '@/domain/statuses'

export type NewIncidentSP = { room?: string; asset?: string }

/** Nội dung trang báo sự cố; dùng cho cả trang đầy đủ lẫn popup. */
export async function NewIncident({ sp, showHeading = true }: { sp: NewIncidentSP; showHeading?: boolean }) {
  const { room, asset } = sp
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'incidents')
  } catch {
    notFound()
  }
  const [facilities, rooms, assets, past] = await Promise.all([
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    // Người chỉ có quyền Sự cố (không có Tài sản) vẫn báo được, chỉ không chọn được tài sản
    listAssets(db, ctx, {}).catch(() => []),
    listIncidents(db, ctx, {}),
  ])
  const contactOptions = canView(ctx, 'contacts')
    ? (await listContacts(db, ctx, {})).map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group }))
    : null
  const roomFacility = room ? (await getRoomDetail(db, ctx, room).catch(() => null))?.room.facilityId : undefined
  const preAsset = asset ? assets.find((a) => a.id === asset) : undefined
  const initialRoom = room ?? (preAsset?.locationKind === 'room' ? preAsset.locationId : undefined)
  // Người chọn được làm thực hiện hoặc theo dõi, theo từng cơ sở
  const people = Object.fromEntries(
    await Promise.all(facilities.map(async (f) => [f.id, await listAssignees(db, ctx, f.id).catch(() => [])] as const)),
  )
  return (
    <div className="space-y-4">
      {showHeading && <h1 className="text-xl font-semibold">Báo sự cố</h1>}
      <IncidentForm
        facilities={facilities.map((f) => ({ id: f.id, name: f.name, commonLocations: f.commonLocations }))}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        assets={assets.map((a) => ({
          id: a.id,
          code: a.code,
          name: a.name,
          category: a.category,
          facilityId: a.facilityId,
          roomId: a.locationKind === 'room' ? a.locationId : null,
        }))}
        peopleByFacility={people}
        currentUserId={ctx.userId}
        contactOptions={contactOptions}
        pastIncidents={past.slice(0, 300).map((i) => {
          const status = INCIDENT_STATUS_LABELS[i.status as IncidentStatus] ?? i.status
          const room = rooms.find((r) => r.id === i.roomId)
          return {
            id: i.id,
            title: i.title,
            status,
            place: [
              facilities.find((f) => f.id === i.facilityId)?.name,
              room ? `Phòng ${room.code}` : i.locationArea,
              formatDateVN(dayVN(i.createdAt)),
            ]
              .filter(Boolean)
              .join(' · '),
            facilityId: i.facilityId,
            roomId: i.roomId,
            assetId: i.assetId,
          }
        })}
        initial={{
          facilityId: roomFacility ?? preAsset?.facilityId,
          roomId: initialRoom,
          assetId: preAsset?.id,
        }}
      />
    </div>
  )
}
