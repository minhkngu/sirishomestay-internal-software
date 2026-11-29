'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { MapPin, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { IconTip, IconTipGroup } from '@/components/ui/tooltip'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { facilityColor } from '@/lib/facility-color'
import { cn } from '@/lib/utils'
import { setIncidentStatusAction } from '../../server/incidents/actions'
import type { BoardItem } from './incident-board'

const COLUMNS = 'lg:grid-cols-[minmax(0,2fr)_6.5rem_7.5rem_minmax(0,1fr)_6rem_9.5rem]'

const STATUS_CHIP: Record<string, string> = {
  new: 'border-amber-200 bg-amber-50 text-amber-800',
  in_progress: 'border-sky-200 bg-sky-50 text-sky-800',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}
const PRIORITY_CHIP: Record<string, string> = {
  high: 'border-rose-200 bg-rose-50 text-rose-700',
  normal: 'border-border/80 bg-muted/60 text-muted-foreground',
  low: 'border-border/80 bg-muted/40 text-muted-foreground',
}
const NEXT: Record<string, ['in_progress' | 'done', string]> = {
  new: ['in_progress', 'Nhận xử lý'],
  in_progress: ['done', 'Hoàn tất'],
}

/** Danh sách sự cố dạng dòng: mỗi dòng đủ thông tin và thao tác nhanh (xem, sửa, đổi trạng thái); xoá nằm trong popup. */
export function IncidentRows({ items, onOpen }: { items: BoardItem[]; onOpen: (id: string, edit?: boolean) => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()

  return (
    <IconTipGroup>
      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div
          className={cn(
            'hidden gap-3 border-b border-border/70 px-4 py-2.5 text-[13px] font-medium text-muted-foreground lg:grid',
            COLUMNS,
          )}
        >
          <span>Sự cố</span>
          <span>Mức độ</span>
          <span>Trạng thái</span>
          <span>Người xử lý</span>
          <span>Ngày báo</span>
          <span className="text-right">Thao tác</span>
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Không có sự cố nào khớp bộ lọc. Đổi bộ lọc hoặc bấm Báo sự cố để thêm mới.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {items.map((i) => {
              const next = NEXT[i.status]
              return (
                <li
                  key={i.id}
                  aria-label={i.title}
                  className={cn('grid grid-cols-2 items-center gap-x-3 gap-y-1.5 px-4 py-3 hover:bg-muted/30', COLUMNS)}
                >
                  <div className="col-span-2 min-w-0 lg:col-span-1">
                    <button
                      type="button"
                      onClick={() => onOpen(i.id)}
                      className="block max-w-full truncate text-left text-sm font-medium hover:text-primary hover:underline"
                    >
                      {i.title}
                    </button>
                    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold',
                          facilityColor(i.facilityId),
                        )}
                      >
                        <MapPin className="size-3" />
                        {i.roomCode ? `Phòng ${i.roomCode}` : 'Khu chung'} · {i.facilityName}
                      </span>
                      <span className="truncate">
                        {[i.assetLabel, i.relatedCount > 0 ? `${i.relatedCount} sự cố cũ` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </p>
                  </div>
                  <span
                    className={cn(
                      'w-fit rounded-md border px-2 py-0.5 text-[11px] font-medium',
                      PRIORITY_CHIP[i.priority] ?? PRIORITY_CHIP.normal,
                    )}
                  >
                    {INCIDENT_PRIORITY_LABELS[i.priority as keyof typeof INCIDENT_PRIORITY_LABELS] ?? i.priority}
                  </span>
                  <span
                    className={cn(
                      'w-fit rounded-md border px-2 py-0.5 text-[11px] font-medium',
                      STATUS_CHIP[i.status] ?? STATUS_CHIP.new,
                    )}
                  >
                    {INCIDENT_STATUS_LABELS[i.status as keyof typeof INCIDENT_STATUS_LABELS] ?? i.status}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">{i.assigneeName ?? 'Chưa giao'}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{i.reportedOn}</span>
                  <div className="col-span-2 -ml-1.5 flex items-center gap-1 lg:col-span-1 lg:ml-0 lg:justify-end">
                    <IconTip label="Sửa nhanh">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Sửa nhanh ${i.title}`}
                        className="text-muted-foreground hover:text-foreground"
                        onClick={() => onOpen(i.id, true)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    </IconTip>
                    {next && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        className="text-primary hover:bg-primary/10 hover:text-primary"
                        onClick={() =>
                          start(async () => {
                            const r = await setIncidentStatusAction(i.id, next[0])
                            if (!r.ok) toast.error(r.error)
                            else router.refresh()
                          })
                        }
                      >
                        {next[1]}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </IconTipGroup>
  )
}
