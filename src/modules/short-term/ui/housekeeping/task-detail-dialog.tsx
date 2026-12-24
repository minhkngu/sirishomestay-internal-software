'use client'

import { DetailDeleteButton } from '@/components/row-actions'
import { useState } from 'react'
import Link from 'next/link'
import { WarningIcon as AlertTriangle, ArrowSquareOutIcon as ExternalLink } from '@phosphor-icons/react/ssr'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { deleteHousekeepingTaskAction, moveHousekeepingTaskAction, updateHousekeepingTaskAction } from '../../actions'
import { CONTACT_CHANNEL_LABELS, type ContactChannel, type HousekeepingStatus } from '../../domain/constants'
import type { HousekeepingTaskItem } from '../../index'
import { VisitTags } from './visit-tags'

export function TaskDetailDialog({
  task,
  open,
  onOpenChange,
  canClean,
  deleteFacilityIds,
}: {
  task: HousekeepingTaskItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
  canClean: boolean
  /** Cơ sở có quyền Xoá Dọn phòng. */
  deleteFacilityIds: string[]
}) {
  const { pending, error, run } = useRun()
  const [status, setStatus] = useState<HousekeepingStatus>(task?.status ?? 'pending')
  const [note, setNote] = useState(task?.note ?? '')
  const [date, setDate] = useState(task?.scheduledDate ?? '')

  if (!task) return null
  const canDeleteTask = canClean && deleteFacilityIds.includes(task.facilityId)

  function save() {
    if (!task) return
    const payload: Record<string, unknown> = { taskId: task.id, note }
    if (canClean) {
      payload.status = status
    } else if (status !== 'done') {
      payload.status = status
    }
    const { id: taskId, scheduledDate, sortOrder } = task
    run(async () => {
      if (date !== scheduledDate) {
        const moved = await moveHousekeepingTaskAction({ taskId, scheduledDate: date, sortOrder })
        if (!moved.ok) return moved
      }
      const res = await updateHousekeepingTaskAction(payload)
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  function quickDelete() {
    if (!task) return
    run(async () => {
      const res = await deleteHousekeepingTaskAction({ taskId: task.id })
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <FormDialog
      title={`Phòng ${task.roomCode} · ${formatDateVN(task.scheduledDate)}`}
      description={task.facilityName}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        {task.staleRoomChangeWarning && (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <span>
                Khách đã chuyển sang <strong>Phòng {task.staleRoomChangeWarning.newRoomCode}</strong>. Lượt dọn cũ này
                có thể đã bị quên xoá.
              </span>
            </div>
            {canDeleteTask && (
              <Button size="xs" variant="destructive" onClick={quickDelete} disabled={pending}>
                Xoá lịch cũ
              </Button>
            )}
          </div>
        )}

        <div className="rounded-xl border border-border/70 bg-muted/20 p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">
              {task.guestName
                ? `Khách: ${task.guestName}`
                : task.source === 'recurring'
                  ? 'Lượt dọn định kỳ'
                  : 'Lượt dọn thủ công'}
            </span>
            {task.canViewGuest && (task.tenantId || task.stayId) && (
              <Link
                prefetch={false}
                href={task.tenantId ? `/tenants/${task.tenantId}` : `/short-term-guests/${task.stayId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Hồ sơ khách <ExternalLink className="size-3" />
              </Link>
            )}
          </div>
          {task.contactChannel && (
            <div className="mt-1 text-xs text-muted-foreground">
              Liên hệ: {CONTACT_CHANNEL_LABELS[task.contactChannel as ContactChannel] ?? task.contactChannel}
              {task.contactHandle ? ` · ${task.contactHandle}` : ''}
            </div>
          )}
          <VisitTags task={task} className="mt-2" />
        </div>

        {canClean && <DateField id="hk-move-date" label="Dời sang ngày" value={date} onValueChange={setDate} />}

        <div className="flex flex-wrap gap-4">
          {canClean && (
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={status === 'done'}
                onChange={(e) => setStatus(e.target.checked ? 'done' : 'pending')}
              />
              Đã dọn
            </label>
          )}
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={status === 'declined'}
              disabled={!canClean && task.status === 'done'}
              onChange={(e) => setStatus(e.target.checked ? 'declined' : 'pending')}
            />
            Báo không dọn
          </label>
        </div>

        <div className="space-y-1.5">
          <Label>Ghi chú</Label>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Ghi chú dọn phòng..."
          />
        </div>

        <Msg error={error} ok={null} />

        <div className="flex items-center justify-between gap-2">
          {canDeleteTask ? <DetailDeleteButton onClick={quickDelete} disabled={pending} /> : <div />}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Đóng
            </Button>
            <Button type="button" onClick={save} disabled={pending}>
              {pending ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </div>
        </div>
      </div>
    </FormDialog>
  )
}
