import Link from 'next/link'
import { cn } from '@/lib/utils'

/** Tab chuyển trang: mỗi tab là một đường dẫn, nên F5, chia sẻ và quay lại giữ đúng tab. */
export function LinkTabs({
  label,
  tabs,
  className,
}: {
  label: string
  tabs: readonly { href: string; label: string; current: boolean }[]
  className?: string
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        'flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl bg-muted p-1 [scrollbar-width:none]',
        className,
      )}
    >
      {tabs.map((tab) => (
        <Link
          prefetch={false}
          key={tab.href}
          href={tab.href}
          aria-current={tab.current ? 'page' : undefined}
          className={cn(
            'inline-flex h-8 shrink-0 items-center rounded-lg px-3 text-[13px] font-medium transition-colors max-md:px-2.5',
            tab.current
              ? 'border border-border/80 bg-card text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
