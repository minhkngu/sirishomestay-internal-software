'use client'

import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { TableCards } from '@/components/table-cards'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'
import { MobileBottomNav } from './mobile-bottom-nav'
import { MobileMenu } from './mobile-menu'
import { NAV_ITEMS } from './nav'
import { Sidebar } from './sidebar'
import { SpaceTabs } from './space-tabs'
import { Topbar } from './topbar'

type Props = {
  children: ReactNode
  hrefs: string[]
  /** Tab của các không gian mà người này mở được. */
  spaceHrefs: string[]
  userName: string
  logoutAction: (formData: FormData) => Promise<void>
}

export function AppShell({ children, hrefs, spaceHrefs, userName, logoutAction }: Props) {
  const [open, setOpen] = useState(false)
  const { isTelegram } = useTelegram()
  const items = NAV_ITEMS.filter((i) => hrefs.includes(i.href))
  const menuRef = useRef<HTMLElement | null>(null)

  // Menu di động: Esc đóng, focus chuyển vào menu khi mở và trở lại nút mở khi đóng.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    menuRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      opener?.focus?.()
    }
  }, [open])

  return (
    <div className="flex min-h-screen flex-col">
      {/* contents: để thanh trên dính theo cả trang, không bị giới hạn trong khung bọc. */}
      <div className={isTelegram ? 'hidden md:contents' : 'contents'}>
        <Topbar items={items} userName={userName} onMenu={() => setOpen(true)}>
          <div className="flex items-center gap-2 text-[13px]">
            <div className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {(userName || 'U')[0].toUpperCase()}
            </div>
            <span className="font-medium text-foreground">{userName}</span>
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
        <aside className="hidden w-56 shrink-0 xl:w-60 border-r border-border/70 bg-sidebar md:sticky md:top-12 md:block md:h-[calc(100vh-3rem)]">
          <Sidebar items={items} />
        </aside>
        {open && (
          <MobileMenu
            ref={menuRef}
            items={items}
            userName={userName}
            logoutAction={logoutAction}
            onClose={() => setOpen(false)}
          />
        )}
        <main
          className={cn(
            'min-w-0 flex-1 p-4 max-md:pt-1 pb-[calc(6.5rem+var(--tg-safe-bottom,0px)+env(safe-area-inset-bottom))] md:px-6 md:py-6 2xl:px-8',
            isTelegram && 'pt-[calc(0.75rem+var(--tg-safe-top,0px))] md:pt-6',
          )}
        >
          <Suspense fallback={null}>
            <SpaceTabs allowed={spaceHrefs} />
          </Suspense>
          {children}
        </main>
      </div>
      <TableCards />
      <MobileBottomNav items={items} onMore={() => setOpen(true)} />
    </div>
  )
}
