import '@/modules/registrations'
import { db } from '@/db/client'
import { getMyEmployeeId } from '@/modules/hr'
import { AppShell } from '@/components/app-shell/app-shell'
import { NAV_ITEMS } from '@/components/app-shell/nav'
import { canView, type UsePermission } from '@/domain/access'
import { listFacilities } from '@/modules/facilities'
import { getAccessContext, getRealAccessContext, getTelegramShareSettings } from '@/modules/platform'
import { RecordAuditHistory, TelegramRecordShare } from '@/modules/platform/ui'
import { listRoles, listUsers } from '@/modules/users'
import { SandboxBanner } from '@/modules/users/ui'
import { logout } from '../login/actions'

/** Trang cá nhân của nhân viên: chỉ hiện khi tài khoản có liên kết hồ sơ nhân sự. */
const MY_HR_PAGES = ['/my-schedule', '/my-payroll', '/my-leaves', '/my-overtime', '/my-advances', '/my-violations']

/** Dữ liệu cho thanh xem thử: đọc bằng quyền thật của quản trị viên, không phải quyền đang xem thử. */
async function loadSandboxBar(ctx: Awaited<ReturnType<typeof getAccessContext>>) {
  const real = await getRealAccessContext()
  const [users, roles, facs] = await Promise.all([
    listUsers(db, real),
    listRoles(db, real),
    listFacilities(db, real, { includeInactive: false, orderBy: 'name' }),
  ])
  return {
    current: { userId: ctx.userId, permissions: [...ctx.permissions], facilityIds: [...ctx.facilityIds] },
    users: users.filter((u) => u.isActive && u.id !== real.userId),
    roles: roles.map((r) => ({ id: r.id, name: r.name, permissions: r.permissions })),
    facilities: facs.map((f) => ({ id: f.id, name: f.name })),
  }
}

export default async function AppLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const ctx = await getAccessContext()
  const [employeeId, shareSettings, sandboxBar] = await Promise.all([
    getMyEmployeeId(db, ctx),
    getTelegramShareSettings(db),
    ctx.sandbox ? loadSandboxBar(ctx) : null,
  ])
  const hrefs = NAV_ITEMS.filter((i) => {
    if (MY_HR_PAGES.includes(i.href)) return Boolean(employeeId)
    if (!i.requires) return true
    const reqs = Array.isArray(i.requires) ? i.requires : [i.requires]
    return reqs.some((r) => canView(ctx, r as UsePermission))
  }).map((i) => i.href)
  return (
    <AppShell hrefs={hrefs} userName={ctx.fullName} logoutAction={logout}>
      {sandboxBar && <SandboxBanner key={sandboxBar.current.userId} {...sandboxBar} />}
      {children}
      {modal}
      <TelegramRecordShare enabled={shareSettings.enabled} />
      <RecordAuditHistory />
    </AppShell>
  )
}
