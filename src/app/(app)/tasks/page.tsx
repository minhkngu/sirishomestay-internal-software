import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { canView } from '@/domain/access'
import { listContacts } from '@/modules/contacts'
import { canAssignTasks, listTaskAssignees, listTasks } from '@/modules/tasks'
import { TaskList } from '@/modules/tasks/ui'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const { open } = await searchParams
  const ctx = await getAccessContext()
  const canAssign = canAssignTasks(ctx)
  const items = await listTasks(db, ctx)
  // Người thực hiện không có quyền Giao việc vẫn sửa được việc của mình nên cần các danh sách chọn.
  const canPick = canAssign || items.some((t) => t.canEdit)
  const [people, facilities, rooms, contacts] = await Promise.all([
    canPick ? listTaskAssignees(db, ctx) : Promise.resolve([]),
    canPick ? listFacilities(db, ctx) : Promise.resolve([]),
    canPick ? listRooms(db, ctx, {}) : Promise.resolve([]),
    canPick && canView(ctx, 'contacts') ? listContacts(db, ctx, {}) : Promise.resolve(null),
  ])
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <PageHeader title="Công việc" />
        <p className="text-[13px] text-muted-foreground max-md:hidden">
          {canAssign
            ? 'Giao việc cho nhân viên và theo dõi tiến độ, hạn hoàn thành.'
            : 'Các việc được giao hoặc bạn được theo dõi.'}
        </p>
      </div>
      <TaskList
        items={items}
        userId={ctx.userId}
        isAdmin={ctx.isAdmin}
        canAssign={canAssign}
        people={people}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name, commonLocations: f.commonLocations }))}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        contactOptions={contacts?.map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group })) ?? null}
        initialOpenId={open ?? null}
      />
    </div>
  )
}
