'use client'

import { MoonIcon, SunIcon } from '@phosphor-icons/react/ssr'
import { setTheme, useTheme } from '@/components/theme'
import { cn } from '@/lib/utils'

/** Nút bật tắt chế độ ban đêm trên thanh đầu trang và menu điện thoại. */
export function ThemeToggle({ className }: { className?: string }) {
  const dark = useTheme() === 'dark'
  const Icon = dark ? SunIcon : MoonIcon
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Chế độ ban đêm"
      title={dark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ ban đêm'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground active:scale-[0.98] md:size-8',
        className,
      )}
    >
      <Icon className="size-5 md:size-4" />
    </button>
  )
}
