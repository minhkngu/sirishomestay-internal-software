'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ListIcon as Menu } from '@phosphor-icons/react/ssr'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'
import { menuPathOf } from './nav-routes'
import { tabHrefs, useMenuPrefs } from './menu-prefs'
import type { NavItem } from './nav'

// Xếp từ trên xuống để icon luôn thẳng hàng, kể cả khi có tên mục dài hai dòng.
const tab =
  'flex min-h-14 min-w-0 flex-col items-center justify-start gap-1 rounded-2xl px-0.5 pt-[7px] pb-1.5 text-[11px] leading-tight font-semibold transition-[color,background-color,transform] ease-base active:scale-[0.98]'

/** Thanh điều hướng đáy màn hình cho điện thoại và Telegram Mini App. */
export function MobileBottomNav({ items, onMore }: { items: NavItem[]; onMore: () => void }) {
  const pathname = menuPathOf(usePathname())
  const { hapticSelect } = useTelegram()

  const prefs = useMenuPrefs()
  const primary = tabHrefs(
    prefs,
    items.map((item) => item.href),
  ).flatMap((href) => items.filter((item) => item.href === href))

  return (
    <nav
      aria-label="Điều hướng nhanh"
      className="fixed inset-x-3 bottom-[calc(0.75rem+var(--tg-safe-bottom,0px)+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md rounded-3xl border border-border bg-card/80 p-2 shadow-lg backdrop-blur-xl md:hidden"
    >
      <div className="grid auto-cols-fr grid-flow-col">
        {primary.map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              onClick={hapticSelect}
              aria-current={active ? 'page' : undefined}
              className={cn(tab, active ? 'bg-primary/12 text-primary' : 'text-muted-foreground')}
            >
              <Icon className="size-6" weight={active ? 'fill' : 'regular'} />
              <span className="line-clamp-2 max-w-full text-center">{item.tabLabel ?? item.label}</span>
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => {
            hapticSelect()
            onMore()
          }}
          className={cn(tab, 'text-muted-foreground')}
        >
          <Menu className="size-6" />
          <span>Thêm</span>
        </button>
      </div>
    </nav>
  )
}
