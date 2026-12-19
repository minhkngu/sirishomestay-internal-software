'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { formatDateVN, todayVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import {
  isOverdue,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskPriority,
  type TaskStatus,
} from '../domain/constants'
import { setTaskStatusAction } from '../server/tasks/actions'
import { TaskThread } from './task-thread'

export type TaskRow = {
  id: string
  title: string
  description: string
  assignerId: string
  assignerName: string
  assignees: { id: string; name: string }[]
  followers: { id: string; name: string }[]
  dueOn: string | null
  priority: string
  status: TaskStatus
  facilityId: string | null
  facilityName: string | null
  roomId: string | null
  placeLabel: string
  locationArea: string
  myRole: string | null
  canEdit: boolean
  canSetStatus: boolean
}

const names = (list: { name: string }[]) => (list.length === 0 ? '—' : list.map((p) => p.name).join(', '))

/** Chi tiết công việc: thông tin, đổi trạng thái và trao đổi (sửa/xoá nằm ở danh sách). */
export function TaskDetailDialog({ task, onClose }: { task: TaskRow; onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const overdue = isOverdue(task, todayVN())

  const setStatus = (status: TaskStatus) =>
    start(async () => {
      const r = await setTaskStatusAction(task.id, status)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      router.refresh()
    })

  return (
    <FormDialog title={task.title} open onOpenChange={(o) => !o && onClose()} size="md">
      <div className="space-y-4">
        <dl className="grid gap-px overflow-hidden rounded-xl border border-border/70 bg-border/70 text-sm sm:grid-cols-3">
          {[
            { label: 'Người thực hiện', value: names(task.assignees) },
            { label: 'Người theo dõi', value: names(task.followers) },
            { label: 'Người giao', value: task.assignerName },
            { label: 'Cơ sở', value: task.facilityName ?? '—' },
            { label: 'Phòng, vị trí', value: task.placeLabel || '—' },
            {
              label: 'Hạn hoàn thành',
              value: task.dueOn ? `${formatDateVN(task.dueOn)}${overdue ? ' · quá hạn' : ''}` : 'Không có hạn',
              danger: overdue,
            },
            {
              label: 'Ưu tiên',
              value: TASK_PRIORITY_LABELS[task.priority as TaskPriority] ?? task.priority,
              danger: task.priority === 'high',
            },
          ].map((f) => (
            <div key={f.label} className="bg-card px-3 py-2">
              <dt className="text-xs text-muted-foreground">{f.label}</dt>
              <dd className={cn('break-words', f.danger && 'font-medium text-destructive')}>{f.value}</dd>
            </div>
          ))}
        </dl>
        {task.description && (
          <div className="space-y-1">
            <h3 className="text-xs font-medium text-muted-foreground">Mô tả</h3>
            <p className="whitespace-pre-wrap rounded-xl bg-muted/30 p-3 text-sm">{task.description}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex gap-0.5 rounded-lg border border-input bg-muted/60 p-0.5"
            role="group"
            aria-label="Trạng thái"
          >
            {TASK_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={task.status === s}
                disabled={pending || !task.canSetStatus}
                onClick={() => setStatus(s)}
                className={cn(
                  'h-8 rounded-md px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60',
                  task.status === s ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {TASK_STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        </div>
        <TaskThread taskId={task.id} />
      </div>
    </FormDialog>
  )
}
