'use client'

import { LogOut } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Ref } from 'react'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'
import { NAV_SECTION_LABELS, NAV_SECTION_ORDER, type NavItem } from './nav'

/** Menu trên điện thoại: tấm trượt từ đáy, mọi mục xếp theo nhóm dạng lưới biểu tượng. */
export function MobileMenu({
  ref,
  items,
  userName,
  logoutAction,
  onClose,
}: {
  ref: Ref<HTMLElement>
  items: NavItem[]
  userName: string
  logoutAction: (formData: FormData) => Promise<void>
  onClose: () => void
}) {
  const pathname = usePathname()
  const { isTelegram, hapticSelect } = useTelegram()
  const activeHref = items
    .filter((i) => (i.href === '/' ? pathname === '/' : pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href

  return (
    <div className="fixed inset-0 z-40 md:hidden" onClick={onClose}>
      <div className="absolute inset-0 animate-in bg-black/40 fade-in-0" />
      <section
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] animate-in flex-col rounded-t-3xl bg-background pb-[calc(0.75rem+var(--tg-safe-bottom,0px)+env(safe-area-inset-bottom))] shadow-2xl duration-200 slide-in-from-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <span aria-hidden className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-input" />
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
            {(userName || 'U')[0].toUpperCase()}
          </div>
          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{userName}</p>
          <form action={logoutAction}>
            <input type="hidden" name="fromTelegram" value={isTelegram ? '1' : '0'} />
            <button
              type="submit"
              className="flex h-10 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] font-medium text-muted-foreground active:bg-muted"
            >
              <LogOut className="size-4" />
              Đăng xuất
            </button>
          </form>
        </div>
        <div className="space-y-4 overflow-y-auto overscroll-contain px-4 pb-2">
          {NAV_SECTION_ORDER.map((section) => {
            const group = items.filter((i) => i.section === section)
            if (group.length === 0) return null
            return (
              <div key={section}>
                {NAV_SECTION_LABELS[section] && (
                  <h2 className="px-1 pb-1.5 text-xs font-medium text-muted-foreground">
                    {NAV_SECTION_LABELS[section]}
                  </h2>
                )}
                <div className="grid grid-cols-4 rounded-2xl bg-card p-1.5">
                  {group.map((item) => {
                    const Icon = item.icon
                    const active = item.href === activeHref
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                          hapticSelect()
                          onClose()
                        }}
                        className="flex flex-col items-center gap-1 rounded-xl px-0.5 py-2 text-center text-[11px] leading-tight font-medium active:bg-muted"
                      >
                        <span
                          className={cn(
                            'flex size-11 items-center justify-center rounded-2xl',
                            active ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground',
                          )}
                        >
                          <Icon className="size-5" />
                        </span>
                        <span className="line-clamp-2">{item.label}</span>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
