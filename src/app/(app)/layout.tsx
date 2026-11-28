import '@/modules/registrations'
import { AppShell } from '@/components/app-shell/app-shell'
import { NAV_ITEMS } from '@/components/app-shell/nav'
import { can } from '@/domain/access'
import { getAccessContext } from '@/modules/platform'
import { logout } from '../login/actions'

export default async function AppLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const ctx = await getAccessContext()
  const hrefs = NAV_ITEMS.filter((i) => {
    if (!i.requires) return true
    const reqs = Array.isArray(i.requires) ? i.requires : [i.requires]
    return reqs.some((r) => can(ctx, r))
  }).map((i) => i.href)
  return (
    <AppShell hrefs={hrefs} userName={ctx.fullName} logoutAction={logout}>
      {children}
      {modal}
    </AppShell>
  )
}
