'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ExternalLink, Trash2 } from 'lucide-react'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { deleteHousekeepingTaskAction, updateHousekeepingTaskAction } from '../../actions'
import { CONTACT_CHANNEL_LABELS, type ContactChannel, type HousekeepingStatus } from '../../domain/constants'
import type { HousekeepingTaskItem } from '../../index'

export function TaskDetailDialog({
  task,
  open,
  onOpenChange,
  assignees,
  canClean,
}: {
  task: HousekeepingTaskItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
  assignees: { id: string; fullName: string }[]
  canClean: boolean
}) {
  const { pending, error, run } = useRun()
  const [status, setStatus] = useState<HousekeepingStatus>(task?.status ?? 'pending')
  const [assignedTo, setAssignedTo] = useState<string>(task?.assignedTo ?? 'unassigned')
  const [note, setNote] = useState(task?.note ?? '')

  if (!task) return null

  function save() {
    if (!task) return
    const payload: Record<string, unknown> = { taskId: task.id, note }
    if (canClean) {
      payload.status = status
      payload.assignedTo = assignedTo === 'unassigned' ? null : assignedTo
    } else if (status !== 'done') {
      payload.status = status
    }
    run(async () => {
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
            {canClean && (
              <Button size="xs" variant="destructive" onClick={quickDelete} disabled={pending}>
                Xoá lịch cũ
              </Button>
            )}
          </div>
        )}

        <div className="rounded-xl border border-border/70 bg-muted/20 p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{task.guestName ? `Khách: ${task.guestName}` : 'Lượt dọn thủ công'}</span>
            {task.canViewGuest && task.stayId && (
              <Link
                href={`/short-term-guests/${task.stayId}`}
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
        </div>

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

        {canClean && (
          <div className="space-y-1.5">
            <Label>Nhân viên phụ trách</Label>
            <Select
              value={assignedTo}
              items={[
                { value: 'unassigned', label: 'Chưa phân công' },
                ...assignees.map((u) => ({ value: u.id, label: u.fullName })),
              ]}
              onValueChange={(v) => setAssignedTo(v ?? 'unassigned')}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder="Chưa phân công" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned">Chưa phân công</SelectItem>
                {assignees.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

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
          {canClean ? (
            <Button type="button" variant="ghost" size="sm" onClick={quickDelete} disabled={pending}>
              <Trash2 className="mr-1 size-4 text-destructive" /> Xoá lượt dọn
            </Button>
          ) : (
            <div />
          )}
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
