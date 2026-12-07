'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'
import { MobileBottomNav } from './mobile-bottom-nav'
import { NAV_ITEMS } from './nav'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'

type Props = {
  children: ReactNode
  hrefs: string[]
  userName: string
  logoutAction: (formData: FormData) => Promise<void>
}

export function AppShell({ children, hrefs, userName, logoutAction }: Props) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const { isTelegram, hapticSelect } = useTelegram()
  const items = NAV_ITEMS.filter((i) => hrefs.includes(i.href))

  const logoutForm = (
    <form action={logoutAction}>
      <input type="hidden" name="fromTelegram" value={isTelegram ? '1' : '0'} />
      <button
        type="submit"
        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 text-xs font-medium text-muted-foreground transition-all hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive active:scale-95 shadow-2xs md:h-8 md:w-auto"
      >
        <span>Đăng xuất</span>
      </button>
    </form>
  )

  return (
    <div className="flex min-h-screen flex-col">
      <div className={cn(isTelegram && 'hidden md:block')}>
        <Topbar onMenu={() => setOpen(true)} hideMenuButton={isTelegram}>
          <div className="flex items-center gap-2 text-[13px]">
            <div className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {(userName || 'U')[0].toUpperCase()}
            </div>
            <span className="hidden font-medium text-foreground sm:inline">{userName}</span>
          </div>
          <span className="h-3.5 w-px bg-border/80" aria-hidden="true" />
          <form action={logoutAction}>
            <input type="hidden" name="fromTelegram" value={isTelegram ? '1' : '0'} />
            <button
              type="submit"
              className="rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            >
              Đăng xuất
            </button>
          </form>
        </Topbar>
      </div>
      <div className="flex flex-1">
        <aside className="hidden w-60 shrink-0 border-r border-border/70 bg-sidebar md:sticky md:top-12 md:block md:h-[calc(100vh-3rem)]">
          <Sidebar items={items} />
        </aside>
        {open && isTelegram && (
          <div className="fixed inset-0 z-40 md:hidden" onClick={() => setOpen(false)}>
            <div className="absolute inset-0 bg-black/40 backdrop-blur-xs" />
            <section
              role="dialog"
              aria-label="Menu"
              className="absolute inset-x-0 bottom-0 flex max-h-[82dvh] flex-col rounded-t-3xl border-t border-border/80 bg-card pb-[calc(1rem+var(--tg-safe-bottom,0px))] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-center pt-2.5 pb-1">
                <span className="h-1 w-10 rounded-full bg-border" />
              </div>
              <div className="flex items-center gap-2.5 border-b border-border/60 px-4 py-2.5">
                <div className="flex size-8 items-center justify-center rounded-xl bg-primary/15 text-xs font-bold text-primary">
                  {(userName || 'U')[0].toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{userName}</p>
                  <p className="text-[11px] text-muted-foreground">Siris Residences</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 overflow-y-auto p-4">
                {items.map((item) => {
                  const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
                  const Icon = item.icon
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => {
                        hapticSelect()
                        setOpen(false)
                      }}
                      className={cn(
                        'flex min-h-18 flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center text-xs font-medium transition-colors active:scale-95',
                        active
                          ? 'border-primary/30 bg-primary/10 font-semibold text-primary'
                          : 'border-border/60 bg-background/60 text-foreground',
                      )}
                    >
                      <Icon className={cn('size-5', active ? 'text-primary' : 'text-muted-foreground')} />
                      <span className="line-clamp-1">{item.label}</span>
                    </Link>
                  )
                })}
              </div>
              <div className="border-t border-border/60 px-4 pt-3">{logoutForm}</div>
            </section>
          </div>
        )}
        {open && !isTelegram && (
          <div className="fixed inset-0 z-40 md:hidden" onClick={() => setOpen(false)}>
            <div className="absolute inset-0 bg-black/30" />
            <aside
              role="dialog"
              aria-label="Menu"
              className="absolute left-0 top-0 h-full w-72 border-r border-border/70 bg-sidebar pt-[var(--tg-safe-top,0px)] pb-[var(--tg-safe-bottom,0px)] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <Sidebar items={items} onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        )}
        <main
          className={cn(
            'min-w-0 flex-1 p-4 pb-[calc(5.25rem+var(--tg-safe-bottom,0px))] md:px-8 md:py-6',
            isTelegram && 'pt-[calc(0.75rem+var(--tg-safe-top,0px))] md:pt-6',
          )}
        >
          {children}
        </main>
      </div>
      <MobileBottomNav items={items} onMore={() => setOpen(true)} />
    </div>
  )
}
