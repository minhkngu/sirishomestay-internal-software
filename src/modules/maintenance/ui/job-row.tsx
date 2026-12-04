'use client'

import { RowDeleteButton, RowEditButton, RowPrimaryButton } from '@/components/row-actions'
import { formatDateVN } from '@/domain/dates'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'
import { INTERVAL_UNIT_LABELS } from '../domain/due-date'
import type { JobItem } from '../server/jobs/service'
import { ContactChip } from '@/modules/contacts/ui'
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
  onEdit,
  onDelete,
}: {
  job: JobItem
  facilityName: string
  onOpen: () => void
  onLog: () => void
  /** Có thì hiện nút sửa / xoá nhanh ngay trên dòng. */
  onEdit?: () => void
  onDelete?: () => void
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
        {job.assetLabel && (
          <span className="rounded-full border border-border/70 px-2 py-0.5 text-xs text-muted-foreground">
            {job.assetLabel}
          </span>
        )}
        <span className="text-xs text-muted-foreground">{ruleText(job)}</span>
        {job.contacts.map((c) => (
          <ContactChip key={c.id} contact={c} />
        ))}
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
        <span className="ml-auto flex items-center gap-1">
          {job.isActive && <RowPrimaryButton onClick={onLog}>Ghi đã làm</RowPrimaryButton>}
          {onEdit && <RowEditButton label={`Sửa ${job.name}`} onClick={onEdit} />}
          {onDelete && <RowDeleteButton label={`Xoá ${job.name}`} onClick={onDelete} />}
        </span>
      </div>
    </li>
  )
}
