import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { db } from '@/db/client'
import { assertCanView } from '@/domain/access'
import { cn } from '@/lib/utils'
import { getAccessContext } from '@/modules/platform'
import { listFacilities } from '@/modules/facilities'
import { listEmployeeBankInfo } from '@/modules/hr'
import { listRoles, listUsers } from '@/modules/users'
import { RoleTable, SandboxEnterButton, UserTable } from '@/modules/users/ui'

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'users')
  } catch {
    notFound()
  }
  const { tab } = await searchParams
  const isRoles = tab === 'roles'
  const [users, roles, facs] = await Promise.all([
    listUsers(db, ctx),
    listRoles(db, ctx),
    listFacilities(db, ctx, { includeInactive: true, orderBy: 'name' }),
  ])
  const linked = await listEmployeeBankInfo(db, { employeeIds: [], userIds: users.map((u) => u.id) })
  // Chỉ chuyển tên xuống trình duyệt, không chuyển số tài khoản.
  const employeeNames = Object.fromEntries(linked.map((e) => [e.userProfileId!, e.fullName]))
  /** Tài khoản mặc định khi vào xem thử: người đầu danh sách đang hoạt động, trừ chính quản trị viên. */
  const sandboxTarget = users.find((u) => u.isActive && u.id !== ctx.userId)
  const tabClass = (on: boolean) =>
    cn(
      'border-b-2 px-3 py-2 text-sm font-medium',
      on ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground',
    )
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Người dùng</h1>
        <div className="flex items-center gap-2">
          {ctx.isAdmin && !ctx.sandbox && sandboxTarget && (
            <SandboxEnterButton targetUserId={sandboxTarget.id} className={buttonVariants({ variant: 'outline' })} />
          )}
          {!isRoles && ctx.isAdmin && (
            <Link prefetch={false} data-fab href="/users/new" className={buttonVariants()}>
              Thêm người dùng
            </Link>
          )}
        </div>
      </div>
      <nav className="flex gap-1 border-b border-border/70" aria-label="Mục">
        <Link prefetch={false} href="/users" className={tabClass(!isRoles)}>
          Người dùng
        </Link>
        <Link prefetch={false} href="/users?tab=roles" className={tabClass(isRoles)}>
          Vai trò
        </Link>
      </nav>
      {isRoles ? (
        <RoleTable roles={roles} />
      ) : (
        <UserTable
          users={users}
          roles={roles}
          facilities={facs.map((f) => ({ id: f.id, name: f.name }))}
          currentUserId={ctx.userId}
          canManage={ctx.isAdmin}
          employeeNames={employeeNames}
        />
      )}
    </div>
  )
}
