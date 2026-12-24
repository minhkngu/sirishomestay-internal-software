'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { menuPathOf } from './nav-routes'
import { NAV_SECTION_LABELS, NAV_SECTION_ORDER, type NavItem } from './nav'

export function Sidebar({
  items,
  onNavigate,
  footer,
  className,
}: {
  items: NavItem[]
  onNavigate?: () => void
  footer?: ReactNode
  className?: string
}) {
  const pathname = menuPathOf(usePathname())
  const activeHref = items
    .filter((item) =>
      item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0]?.href
  const grouped = NAV_SECTION_ORDER.map((section) => ({
    section,
    label: NAV_SECTION_LABELS[section],
    items: items.filter((i) => i.section === section),
  })).filter((g) => g.items.length > 0)

  return (
    <div className={cn('flex h-full flex-col justify-between overflow-hidden p-3', className)}>
      <nav aria-label="Menu chính" className="flex flex-1 flex-col gap-1 overflow-y-auto pr-1">
        {grouped.map((group) => (
          <div key={group.section} className="flex flex-col gap-0.5">
            {group.label && (
              <div className="px-2.5 pt-3.5 pb-1 text-xs font-medium tracking-wide text-muted-foreground/75">
                {group.label}
              </div>
            )}
            {group.items.map((i) => {
              const active = i.href === activeHref
              const Icon = i.icon
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  prefetch={false}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'group flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-5 font-medium transition-colors duration-150',
                    active
                      ? 'bg-primary/10 font-semibold text-primary'
                      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                  )}
                >
                  <Icon
                    className={cn(
                      'mt-0.5 size-4 shrink-0 transition-colors',
                      active ? 'text-primary' : 'text-muted-foreground/80 group-hover:text-foreground',
                    )}
                  />
                  <span>{i.label}</span>
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="mt-auto shrink-0 space-y-2 border-t border-border/60 px-2 pt-3 text-xs text-muted-foreground">
        {footer}
        <div>
          <p className="font-medium text-foreground">Siris Residences</p>
          <p className="text-xs text-muted-foreground">Quản trị căn hộ dịch vụ</p>
        </div>
      </div>
    </div>
  )
}
