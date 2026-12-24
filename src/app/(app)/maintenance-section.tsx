import { db } from '@/db/client'
import { can, canDelete, type AccessContext, canView } from '@/domain/access'
import { listContacts } from '@/modules/contacts'
import { listFacilities, listRooms } from '@/modules/facilities'
import { listJobs, listJobStaff } from '@/modules/maintenance'
import { JobSection } from '@/modules/maintenance/ui'

/** Mục Bảo trì định kỳ dùng chung cho trang toà và trang phòng; trả null nếu không có quyền ở toà đó. */
export async function MaintenanceSection({
  ctx,
  facilityId,
  roomId,
}: {
  ctx: AccessContext
  facilityId: string
  roomId?: string
}) {
  if (!canView(ctx, 'maintenance', facilityId)) return null
  const [jobs, facilities, rooms, staff, contacts] = await Promise.all([
    listJobs(db, ctx, { facilityId, roomId, tab: 'all' }),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    listJobStaff(db, ctx),
    canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
  ])
  return (
    <JobSection
      jobs={jobs}
      facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
      rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
      staff={staff}
      contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
      userId={ctx.userId}
      canDelete={canDelete(ctx, 'maintenance', facilityId)}
      canEdit={can(ctx, 'maintenance', facilityId)}
      facilityId={facilityId}
      roomId={roomId}
    />
  )
}
