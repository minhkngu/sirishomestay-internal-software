import { RepeatIcon as Repeat } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { HOUSEKEEPING_SOURCE_LABELS } from '../../domain/constants'
import { movedFrom, movedLabel } from '../../domain/recurring-cleaning'
import type { HousekeepingTaskItem } from '../../index'

const TAG = 'inline-flex items-center rounded border px-1 py-px text-xs leading-tight font-medium'

/**
 * Thẻ loại lượt dọn ("Lịch định kỳ" hoặc "Ngắn hạn") và "Dời ngày".
 * `compact` (lịch tháng): loại đã thể hiện bằng nền tím và biểu tượng lặp trên thẻ, nên chỉ hiện thẻ dời ngày.
 */
export function VisitTags({
  task,
  className,
  compact,
}: {
  task: HousekeepingTaskItem
  className?: string
  compact?: boolean
}) {
  const planned = movedFrom(task)
  const recurring = task.source === 'recurring'
  if (compact && !planned) return null
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      {!compact &&
        (recurring ? (
          <span className={cn(TAG, 'gap-1 border-violet-200 bg-violet-50 text-violet-800')}>
            <Repeat weight="bold" className="size-3" />
            {HOUSEKEEPING_SOURCE_LABELS.recurring}
          </span>
        ) : (
          <span className={cn(TAG, 'border-border text-muted-foreground')}>Ngắn hạn</span>
        ))}
      {planned && <span className={cn(TAG, 'border-amber-300 bg-amber-50 text-amber-900')}>{movedLabel(planned)}</span>}
    </div>
  )
}
