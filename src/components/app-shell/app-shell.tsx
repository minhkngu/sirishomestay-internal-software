'use client'

import { useState, type ReactNode } from 'react'
import { NAV_ITEMS } from './nav'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'

type Props = {
  children: ReactNode
  hrefs: string[]
  userName: string
  logoutAction: () => Promise<void>
}

export function AppShell({ children, hrefs, userName, logoutAction }: Props) {
  const [open, setOpen] = useState(false)
  const items = NAV_ITEMS.filter((i) => hrefs.includes(i.href))
  return (
    <div className="flex min-h-screen flex-col">
      <Topbar onMenu={() => setOpen(true)}>
        <div className="flex items-center gap-2 text-[13px]">
          <div className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {(userName || 'U')[0].toUpperCase()}
          </div>
          <span className="hidden font-medium text-foreground sm:inline">{userName}</span>
        </div>
        <span className="h-3.5 w-px bg-border/80" aria-hidden="true" />
        <form action={logoutAction}>
          <button
            type="submit"
            className="rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
          >
            Đăng xuất
          </button>
        </form>
      </Topbar>
      <div className="flex flex-1">
        <aside className="hidden w-60 shrink-0 border-r border-border/70 bg-sidebar md:sticky md:top-12 md:block md:h-[calc(100vh-3rem)]">
          <Sidebar items={items} />
        </aside>
        {open && (
          <div className="fixed inset-0 z-40 md:hidden" onClick={() => setOpen(false)}>
            <div className="absolute inset-0 bg-black/30" />
            <aside
              role="dialog"
              aria-label="Menu"
              className="absolute left-0 top-0 h-full w-64 border-r border-border/70 bg-sidebar shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <Sidebar items={items} onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        )}
        <main className="min-w-0 flex-1 p-4 md:px-8 md:py-6">{children}</main>
      </div>
    </div>
  )
}
