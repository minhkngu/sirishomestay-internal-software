import '@/modules/registrations'
import { db } from '@/db/client'
import { getMyEmployeeId } from '@/modules/hr'
import { AppShell } from '@/components/app-shell/app-shell'
import { NAV_ITEMS } from '@/components/app-shell/nav'
import { canView, type UsePermission } from '@/domain/access'
import { getAccessContext } from '@/modules/platform'
import { logout } from '../login/actions'

export default async function AppLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const ctx = await getAccessContext()
  const employeeId = await getMyEmployeeId(db, ctx)
  const hrefs = NAV_ITEMS.filter((i) => {
    if (['/my-schedule', '/my-attendance', '/my-payroll'].includes(i.href)) return Boolean(employeeId)
    if (!i.requires) return true
    const reqs = Array.isArray(i.requires) ? i.requires : [i.requires]
    return reqs.some((r) => canView(ctx, r as UsePermission))
  }).map((i) => i.href)
  return (
    <AppShell hrefs={hrefs} userName={ctx.fullName} logoutAction={logout}>
      {children}
      {modal}
    </AppShell>
  )
}
