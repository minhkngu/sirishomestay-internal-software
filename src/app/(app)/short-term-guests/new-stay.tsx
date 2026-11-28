import { db } from '@/db/client'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { NewStayForm } from '@/modules/short-term/ui'

export async function NewStay({ showHeading = true }: { showHeading?: boolean }) {
  const ctx = await getAccessContext()
  const [facilities, rooms] = await Promise.all([listFacilities(db, ctx), listRooms(db, ctx)])
  const activeFacilities = facilities.filter((f) => f.isActive).map((f) => ({ id: f.id, name: f.name }))
  const activeRooms = rooms
    .filter((r) => r.isActive)
    .map((r) => ({ id: r.id, facilityId: r.facilityId, code: r.code }))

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
