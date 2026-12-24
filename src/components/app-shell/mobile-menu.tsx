'use client'

import { SignOutIcon as LogOut, SlidersHorizontalIcon as Sliders, XIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, type Ref } from 'react'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'
import { menuPathOf } from './nav-routes'
import { MenuCustomize } from './menu-customize'
import { useMenuPrefs } from './menu-prefs'
import { NAV_SECTION_LABELS, NAV_SECTION_ORDER, type NavItem } from './nav'
import { ThemeToggle } from './theme-toggle'

/** Menu trên điện thoại: bảng phủ toàn màn hình, mọi mục xếp theo nhóm dạng lưới biểu tượng. */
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
  const pathname = menuPathOf(usePathname())
  const { isTelegram, hapticSelect } = useTelegram()
  const [editing, setEditing] = useState(false)
  const prefs = useMenuPrefs()
  const shown = items.filter((i) => !prefs.hidden.includes(i.href))
  const activeHref = items
    .filter((i) => (i.href === '/' ? pathname === '/' : pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href

  return (
    <section
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
      className="fixed inset-0 z-40 flex animate-in flex-col bg-background/95 pt-[var(--tg-safe-top,0px)] pb-[calc(var(--tg-safe-bottom,0px)+env(safe-area-inset-bottom))] backdrop-blur-2xl duration-300 ease-base fade-in-0 md:hidden"
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-base font-semibold text-primary">
          {(userName || 'U')[0].toUpperCase()}
        </div>
        <p className="min-w-0 flex-1 truncate text-lg font-semibold">{editing ? 'Tuỳ chỉnh menu' : userName}</p>
        {editing ? (
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="h-11 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground active:scale-[0.98]"
          >
            Xong
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label="Tuỳ chỉnh menu"
              className="flex size-11 items-center justify-center rounded-full bg-card active:scale-[0.98]"
            >
              <Sliders className="size-5" />
            </button>
            <ThemeToggle className="size-11 bg-card" />
          </>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng menu"
          className="flex size-11 animate-in items-center justify-center rounded-full bg-card duration-500 ease-base spin-in-90 active:scale-[0.98]"
        >
          <XIcon className="size-5" />
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4">
        {editing && <MenuCustomize items={items} prefs={prefs} />}
        {NAV_SECTION_ORDER.map((section) => {
          const group = editing ? [] : shown.filter((i) => i.section === section)
          if (group.length === 0) return null
          return (
            <div key={section}>
              {NAV_SECTION_LABELS[section] && (
                <h2 className="px-2 pb-2 text-sm font-semibold text-muted-foreground">{NAV_SECTION_LABELS[section]}</h2>
              )}
              <div className="grid grid-cols-3 gap-1 rounded-3xl bg-card p-2">
                {group.map((item) => {
                  const Icon = item.icon
                  const active = item.href === activeHref
                  return (
                    <Link
                      prefetch={false}
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        hapticSelect()
                        onClose()
                      }}
                      // Các mục vào lần lượt theo thứ tự đọc, tổng cộng không quá 400ms.
                      style={{ animationDelay: `${Math.min(items.indexOf(item) * 60, 400)}ms` }}
                      className={cn(
                        'flex min-h-20 animate-in flex-col items-center justify-start gap-2 rounded-2xl px-1 pt-3 pb-2 text-center text-xs font-semibold duration-500 ease-base fill-mode-backwards fade-in-0 slide-in-from-bottom-6 active:bg-muted',
                        active && 'bg-primary text-primary-foreground active:bg-primary',
                      )}
                    >
                      <Icon className={cn('size-6', !active && 'text-primary')} weight={active ? 'fill' : 'regular'} />
                      <span className="line-clamp-2">{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )
        })}
        <form action={logoutAction} className={cn(editing && 'hidden')}>
          <input type="hidden" name="fromTelegram" value={isTelegram ? '1' : '0'} />
          <button
            type="submit"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-3xl bg-card text-base font-semibold text-destructive active:scale-[0.98]"
          >
            <LogOut className="size-5" />
            Đăng xuất
          </button>
        </form>
      </div>
    </section>
  )
}
