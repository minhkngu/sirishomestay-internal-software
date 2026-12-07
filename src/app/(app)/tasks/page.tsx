import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { canAssignTasks, listTaskAssignees, listTasks } from '@/modules/tasks'
import { TaskList } from '@/modules/tasks/ui'
import { listFacilities } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'

export default async function TasksPage() {
  const ctx = await getAccessContext()
  const canAssign = canAssignTasks(ctx)
  const [items, assignees, facilities] = await Promise.all([
    listTasks(db, ctx),
    canAssign ? listTaskAssignees(db, ctx) : Promise.resolve([]),
    canAssign ? listFacilities(db, ctx) : Promise.resolve([]),
  ])
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <PageHeader title="Công việc" />
        <p className="text-[13px] text-muted-foreground max-md:hidden">
          {canAssign ? 'Giao việc cho nhân viên và theo dõi tiến độ, hạn hoàn thành.' : 'Các việc được giao cho bạn.'}
        </p>
      </div>
      <TaskList
        items={items}
        userId={ctx.userId}
        isAdmin={ctx.isAdmin}
        canAssign={canAssign}
        assignees={assignees}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
      />
    </div>
  )
}
