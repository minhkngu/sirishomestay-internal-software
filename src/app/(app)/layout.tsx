import '@/modules/registrations'
import { db } from '@/db/client'
import { getMyEmployeeId } from '@/modules/hr'
import { AppShell } from '@/components/app-shell/app-shell'
import { NAV_ITEMS } from '@/components/app-shell/nav'
import { canView, type UsePermission } from '@/domain/access'
import { getAccessContext, getTelegramShareSettings } from '@/modules/platform'
import { RecordAuditHistory, TelegramRecordShare } from '@/modules/platform/ui'
import { logout } from '../login/actions'

/** Trang cá nhân của nhân viên: chỉ hiện khi tài khoản có liên kết hồ sơ nhân sự. */
const MY_HR_PAGES = ['/my-schedule', '/my-payroll', '/my-leaves', '/my-overtime', '/my-advances', '/my-violations']

export default async function AppLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const ctx = await getAccessContext()
  const [employeeId, shareSettings] = await Promise.all([getMyEmployeeId(db, ctx), getTelegramShareSettings(db)])
  const hrefs = NAV_ITEMS.filter((i) => {
    if (MY_HR_PAGES.includes(i.href)) return Boolean(employeeId)
    if (!i.requires) return true
    const reqs = Array.isArray(i.requires) ? i.requires : [i.requires]
    return reqs.some((r) => canView(ctx, r as UsePermission))
  }).map((i) => i.href)
  return (
    <AppShell hrefs={hrefs} userName={ctx.fullName} logoutAction={logout}>
      {children}
      {modal}
      <TelegramRecordShare enabled={shareSettings.enabled} />
      <RecordAuditHistory />
    </AppShell>
  )
}
