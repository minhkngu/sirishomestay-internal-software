'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu } from 'lucide-react'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'
import type { NavItem } from './nav'

const PRIORITY_HREFS = ['/', '/rooms', '/meters', '/incidents', '/invoices', '/contracts', '/facilities']

/** Thanh điều hướng đáy màn hình cho điện thoại và Telegram Mini App. */
export function MobileBottomNav({ items, onMore }: { items: NavItem[]; onMore: () => void }) {
  const pathname = usePathname()
  const { hapticSelect } = useTelegram()

  const byHref = new Map(items.map((item) => [item.href, item]))
  const primary: NavItem[] = []
  for (const href of PRIORITY_HREFS) {
    const match = byHref.get(href)
    if (match) primary.push(match)
    if (primary.length === 4) break
  }
  if (primary.length < 4) {
    for (const item of items) {
      if (!primary.some((p) => p.href === item.href)) primary.push(item)
      if (primary.length === 4) break
    }
  }

  return (
    <nav
      aria-label="Điều hướng nhanh"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 pb-[calc(var(--tg-safe-bottom,0px)+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
    >
      <div className="grid grid-cols-5">
        {primary.map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={hapticSelect}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-medium transition-colors active:scale-95',
                active ? 'text-primary font-semibold' : 'text-muted-foreground',
              )}
            >
              <span className={cn('flex h-7 w-14 items-center justify-center rounded-full', active && 'bg-primary/12')}>
                <Icon className="size-5" />
              </span>
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => {
            hapticSelect()
            onMore()
          }}
          className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-medium text-muted-foreground transition-colors active:scale-95"
        >
          <span className="flex h-7 w-14 items-center justify-center">
            <Menu className="size-5" />
          </span>
          <span>Thêm</span>
        </button>
      </div>
    </nav>
  )
}
