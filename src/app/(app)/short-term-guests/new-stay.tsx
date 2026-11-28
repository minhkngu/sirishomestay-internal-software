import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCan } from '@/domain/access'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { NewStayForm } from '@/modules/short-term/ui'

export async function NewStay({ showHeading = true }: { showHeading?: boolean }) {
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'short_term_guests')
  } catch {
    notFound()
  }
  const [facilities, rooms] = await Promise.all([listFacilities(db, ctx), listRooms(db, ctx, {})])
  const activeFacilities = facilities.filter((f) => f.isActive).map((f) => ({ id: f.id, name: f.name }))
  const activeRooms = rooms.map((r) => ({ id: r.id, facilityId: r.facilityId, code: r.code }))

  return (
    <div className="space-y-4">
      {showHeading && (
        <div>
          <h1 className="text-xl font-semibold">Thêm khách ngắn hạn</h1>
          <p className="text-sm text-muted-foreground">
            Lưu thông tin khách lưu trú ngắn hạn và tự động tạo lịch dọn phòng mỗi 4 ngày.
          </p>
        </div>
      )}
      <NewStayForm facilities={activeFacilities} rooms={activeRooms} />
    </div>
  )
}
