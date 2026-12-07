'use client'

import { Building, ChevronLeft } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import type { NavItem } from './nav'

/**
 * Thanh trên cùng. Trên điện thoại hoạt động như app bar: trang con có nút quay lại, tiêu đề trang
 * hiện lên khi tiêu đề lớn đã cuộn khuất, ảnh đại diện mở menu. Đăng xuất nằm trong menu.
 */
export function Topbar({
  items,
  userName,
  onMenu,
  children,
}: {
  items: NavItem[]
  userName: string
  onMenu: () => void
  children?: ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [scrolled, setScrolled] = useState({ path: '', title: '' })
  const isDetail = !items.some((i) => i.href === pathname)

  useEffect(() => {
    const update = () => {
      const heading = document.querySelector('main h1')
      const hidden = heading && heading.getBoundingClientRect().bottom < 48
      setScrolled({ path: pathname, title: hidden ? (heading.textContent ?? '') : '' })
    }
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [pathname])

  const title = scrolled.path === pathname ? scrolled.title : ''

  return (
    <header className="sticky top-0 z-30 flex min-h-12 items-center gap-3 border-b border-border/70 bg-card/95 px-4 pt-[var(--tg-safe-top,0px)] backdrop-blur-sm md:px-6">
      {isDetail && (
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Quay lại"
          className="-ml-2 flex size-10 shrink-0 items-center justify-center rounded-full text-primary active:bg-muted md:hidden"
        >
          <ChevronLeft className="size-6" />
        </button>
      )}

      <div className="flex min-w-0 items-center gap-2">
        {!title && !isDetail && <Building className="size-4 shrink-0 text-primary" />}
        {title && <span className="truncate text-[15px] font-semibold text-foreground md:hidden">{title}</span>}
        <span className={`text-[15px] font-semibold tracking-tight text-foreground ${title ? 'hidden md:inline' : ''}`}>
          <span className="sm:hidden">Siris</span>
          <span className="hidden sm:inline">Siris Residences</span>
        </span>
      </div>

      <div className="ml-auto hidden items-center gap-3 md:flex">{children}</div>
      <button
        type="button"
        onClick={onMenu}
        aria-label="Mở menu"
        className="ml-auto flex size-10 shrink-0 items-center justify-center md:hidden"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-[13px] font-semibold text-primary">
          {(userName || 'U')[0].toUpperCase()}
        </span>
      </button>
    </header>
  )
}
