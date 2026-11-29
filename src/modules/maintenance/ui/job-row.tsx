'use client'

import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'
import { INTERVAL_UNIT_LABELS } from '../domain/due-date'
import type { JobItem } from '../server/jobs/service'
import { DueChip } from './due-chip'

export const ruleText = (j: Pick<JobItem, 'intervalValue' | 'intervalUnit' | 'scheduleMode' | 'anchorDate'>) =>
  `Mỗi ${j.intervalValue} ${INTERVAL_UNIT_LABELS[j.intervalUnit]}, ${
    j.scheduleMode === 'fixed' ? `cố định từ ${formatDateVN(j.anchorDate)}` : 'tính từ ngày làm xong'
  }`

/** Dòng việc định kỳ hai hàng: tên + vị trí; hạn + lần trước + nút Ghi đã làm. Dùng ở danh sách và trang toà, phòng. */
export function JobRow({
  job,
  facilityName,
  onOpen,
  onLog,
}: {
  job: JobItem
  facilityName: string
  onOpen: () => void
  onLog: () => void
}) {
  return (
    <li className={cn('px-4 py-2.5 hover:bg-muted/30', !job.isActive && 'opacity-60')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 text-left text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {job.name}
        </button>
        <span className={cn('rounded-full border px-2 py-0.5 text-xs', facilityColor(job.facilityId))}>
          {job.roomCode ? `Phòng ${job.roomCode} · ${facilityName}` : `Cả toà ${facilityName}`}
        </span>
        <span className="text-xs text-muted-foreground">{ruleText(job)}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {job.isActive ? (
          <DueChip nextDueOn={job.nextDueOn} status={job.status} />
        ) : (
          <span className="text-xs">Đã tắt</span>
        )}
        <span className="text-xs text-muted-foreground">
          {job.lastDoneOn
            ? `Lần trước ${formatDateVN(job.lastDoneOn)}${job.lastDoneBy ? ` · ${job.lastDoneBy}` : ''}`
            : 'Chưa làm lần nào'}
        </span>
        {job.isActive && (
          <Button size="sm" className="ml-auto" onClick={onLog}>
            Ghi đã làm
          </Button>
        )}
      </div>
    </li>
  )
}
