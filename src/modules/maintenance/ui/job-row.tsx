'use client'

import { RowDeleteButton, RowDoneButton, RowEditButton } from '@/components/row-actions'
import { HoverTip } from '@/components/ui/tooltip'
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

/** Tiến độ đợt đang dở; rê chuột xem phòng đã làm và phòng còn lại. */
function RoomProgress({ job }: { job: Pick<JobItem, 'jobRooms' | 'doneRoomIds'> }) {
  const groups = [
    {
      label: 'Đã làm',
      rooms: job.jobRooms.filter((r) => job.doneRoomIds.includes(r.id)),
      chip: 'bg-emerald-50 text-emerald-800',
    },
    { label: 'Còn lại', rooms: job.jobRooms.filter((r) => !job.doneRoomIds.includes(r.id)), chip: 'bg-muted' },
  ]
  return (
    <HoverTip
      content={
        <div className="max-w-64 space-y-2 px-1.5 py-1">
          {groups.map((g) => (
            <div key={g.label} className="space-y-1">
              <p className="font-medium">
                {g.label} ({g.rooms.length})
              </p>
              <ul className="flex flex-wrap gap-1 tabular-nums">
                {g.rooms.map((r) => (
                  <li key={r.id} className={cn('rounded-md px-1.5 py-0.5', g.chip)}>
                    {r.code}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      }
    >
      <button
        type="button"
        className="cursor-default text-xs font-medium whitespace-nowrap tabular-nums underline decoration-dotted underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {job.doneRoomIds.length}/{job.jobRooms.length} phòng
      </button>
    </HoverTip>
  )
}

export const placeText = (j: Pick<JobItem, 'roomCode' | 'jobRooms'>) =>
  j.roomCode ? `Phòng ${j.roomCode}` : j.jobRooms.length ? `${j.jobRooms.length} phòng` : 'Cả toà'

/** Dòng việc định kỳ: tên + chu kỳ, vị trí, hạn + lần trước, thao tác. Dùng ở danh sách và trang toà, phòng. */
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
    <li className={cn('@container px-4 py-3 hover:bg-muted/30', !job.isActive && 'opacity-60')}>
      {/* Rộng: bốn cột thẳng hàng giữa các dòng. Hẹp (điện thoại, trang phòng): xếp chồng. */}
      <div className="grid gap-2 @5xl:grid-cols-[minmax(0,1fr)_11rem_8rem_6rem_12rem_7rem] @5xl:items-center @5xl:gap-4">
        <div className="min-w-0 space-y-0.5">
          <button
            type="button"
            onClick={onOpen}
            className="max-w-full truncate text-left text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {job.name}
          </button>
          <p className="text-xs text-muted-foreground">{ruleText(job)}</p>
          {job.contacts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {job.contacts.map((c) => (
                <ContactChip key={c.id} contact={c} />
              ))}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap gap-1.5 @5xl:flex-col @5xl:items-start @5xl:gap-1">
          <span className={cn('rounded-full border px-2 py-0.5 text-xs', facilityColor(job.facilityId))}>
            {job.roomCode || job.jobRooms.length ? `${placeText(job)} · ${facilityName}` : `Cả toà ${facilityName}`}
          </span>
          {job.assetLabel && (
            <span className="max-w-full truncate rounded-full border border-border/70 px-2 py-0.5 text-xs text-muted-foreground">
              {job.assetLabel}
            </span>
          )}
        </div>
        <div>
          {job.isActive ? (
            <DueChip nextDueOn={job.nextDueOn} status={job.status} />
          ) : (
            <span className="text-xs">Đã tắt</span>
          )}
        </div>
        {/* Ô trống vẫn giữ chỗ để các cột thẳng hàng khi rộng. */}
        <div className={cn(job.doneRoomIds.length === 0 && 'hidden @5xl:block')}>
          {job.doneRoomIds.length > 0 && <RoomProgress job={job} />}
        </div>
        <div className="text-xs">
          {job.lastDoneOn ? (
            <>
              <p className="text-muted-foreground">Cập nhật gần nhất</p>
              <p className="tabular-nums">
                {formatDateVN(job.lastDoneOn)}
                {job.lastDoneBy ? ` · ${job.lastDoneBy}` : ''}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Chưa làm lần nào</p>
          )}
        </div>
        <div className="flex items-center justify-end gap-1">
          {job.isActive && <RowDoneButton label="Ghi đã làm" onClick={onLog} />}
          {onEdit && <RowEditButton label={`Sửa ${job.name}`} onClick={onEdit} />}
          {onDelete && <RowDeleteButton label={`Xoá ${job.name}`} onClick={onDelete} />}
        </div>
      </div>
    </li>
  )
}
