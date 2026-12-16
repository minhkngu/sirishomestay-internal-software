'use client'

import { BuildingIcon as Building, CaretLeftIcon as ChevronLeft } from '@phosphor-icons/react/ssr'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import type { NavItem } from './nav'
import { ThemeToggle } from './theme-toggle'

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
    let frame = 0
    const measure = () => {
      frame = 0
      const heading = document.querySelector('main h1')
      const hidden = heading && heading.getBoundingClientRect().bottom < 48
      setScrolled({ path: pathname, title: hidden ? (heading.textContent ?? '') : '' })
    }
    const update = () => {
      frame ||= requestAnimationFrame(measure)
    }
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      window.removeEventListener('scroll', update)
      cancelAnimationFrame(frame)
    }
  }, [pathname])

  const title = scrolled.path === pathname ? scrolled.title : ''

  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center gap-3 bg-background/80 px-4 pt-[var(--tg-safe-top,0px)] backdrop-blur-xl md:min-h-12 md:border-b md:border-border/70 md:bg-card/95 md:px-6">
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

      {/* Chừa chỗ cho nút thao tác của trang nằm bên phải thanh. */}
      <div className="flex min-w-0 items-center gap-2 max-md:max-w-36">
        {!title && !isDetail && <Building className="size-4 shrink-0 text-primary max-md:hidden" />}
        {title && <span className="truncate text-[15px] font-semibold text-foreground md:hidden">{title}</span>}
        <span className="hidden text-[15px] font-semibold tracking-tight text-foreground md:inline">
          Siris Residences
        </span>
      </div>

      <ThemeToggle className="ml-auto max-md:invisible" />
      <div className="hidden items-center gap-3 md:flex">{children}</div>
      <button
        type="button"
        onClick={onMenu}
        aria-label="Mở menu"
        className="-ml-2 flex size-10 shrink-0 items-center justify-center md:hidden"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-[13px] font-semibold text-primary">
          {(userName || 'U')[0].toUpperCase()}
        </span>
      </button>
    </header>
  )
}
