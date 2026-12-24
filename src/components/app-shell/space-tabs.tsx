'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { LinkTabs } from '@/components/link-tabs'
import { SPACES } from './nav-routes'

/** Thanh tab của không gian Nhân sự, Của tôi. Đổi tab giữ tháng đang xem. */
export function SpaceTabs({ allowed }: { allowed: string[] }) {
  const pathname = usePathname()
  const month = useSearchParams().get('month')
  const space = SPACES.find((s) => s.tabs.some((tab) => tab.href === pathname))
  const tabs = space?.tabs.filter((tab) => allowed.includes(tab.href)) ?? []
  if (!space || tabs.length < 2) return null
  const query = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? `?month=${month}` : ''
  return (
    <LinkTabs
      label={space.label}
      className="mb-4"
      tabs={tabs.map((tab) => ({ href: `${tab.href}${query}`, label: tab.label, current: tab.href === pathname }))}
    />
  )
}
