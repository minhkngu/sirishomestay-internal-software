import { cn } from '@/lib/utils'

export function Panel({
  title,
  count,
  action,
  children,
  className,
}: {
  title: string
  count?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-2xl border border-border/80 bg-card', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
        <h3 className="text-sm font-semibold text-foreground">
          {title}
          {count !== undefined && (
            <span className="ml-2 text-xs font-normal tabular-nums text-muted-foreground">{count}</span>
          )}
        </h3>
        {action}
      </div>
      <div className="px-5 pb-4 pt-2">{children}</div>
    </section>
  )
}
