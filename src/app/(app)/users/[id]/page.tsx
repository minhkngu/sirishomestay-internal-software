import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { listFacilities } from '@/modules/facilities'
import { listEmployeeBankInfo } from '@/modules/hr'
import { getAccessContext } from '@/modules/platform'
import { listRoles, listUsers } from '@/modules/users'
import { UserForm } from '@/modules/users/ui'

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAccessContext()
  // Trang sửa người dùng chỉ dành cho admin
  if (!ctx.isAdmin) notFound()
  const facs = (await listFacilities(db, ctx, { includeInactive: true, orderBy: 'name' })).map((f) => ({
    id: f.id,
    name: f.name,
  }))
  const user = (await listUsers(db, ctx)).find((u) => u.id === id)
  if (!user) notFound()
  const roles = await listRoles(db, ctx)
  const [employee] = await listEmployeeBankInfo(db, { employeeIds: [], userIds: [id] })
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{user.fullName}</h1>
      <UserForm
        facilities={facs}
        roles={roles}
        user={user}
        canSandbox={!ctx.sandbox && user.id !== ctx.userId}
        employeeName={employee?.fullName}
      />
    </div>
  )
}
