'use client'

import { useCallback, useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { PlacesChecklist } from '@/components/places-checklist'
import { dayVN, formatDateVN, todayVN } from '@/domain/dates'
import type { Place } from '@/domain/places'
import { cn } from '@/lib/utils'
import { ContactChip, type ContactChipValue } from '@/modules/contacts/ui'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import {
  isOverdue,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskPriority,
  type TaskStatus,
} from '../domain/constants'
import {
  getTaskPanelAction,
  listTaskPhotosAction,
  setTaskPlaceDoneAction,
  setTaskStatusAction,
} from '../server/tasks/actions'
import { TaskThread, type TaskThreadComment } from './task-thread'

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
  placeLabel: string
  places: Place[]
  contacts: ContactChipValue[]
  createdAt: string
  myRole: string | null
  canEdit: boolean
  canSetStatus: boolean
}

const names = (list: { name: string }[]) => (list.length === 0 ? '—' : list.map((p) => p.name).join(', '))

/** Chi tiết công việc: thông tin, đổi trạng thái, tick vị trí, ảnh và trao đổi (sửa/xoá nằm ở danh sách). */
export function TaskDetailDialog({ task, onClose }: { task: TaskRow; onClose: () => void }) {
  const [pending, start] = useTransition()
  const overdue = isOverdue(task, todayVN())
  const [photos, setPhotos] = useState<{ id: string; name: string }[]>([])
  const [comments, setComments] = useState<TaskThreadComment[] | null>(null)
  const loadPhotos = useCallback(async () => {
    const r = await listTaskPhotosAction(task.id)
    if (r.ok) setPhotos(r.data)
    else toast.error(r.error)
  }, [task.id])

  useEffect(() => {
    let alive = true
    void getTaskPanelAction(task.id).then((r) => {
      if (!alive) return
      if (!r.ok) return void toast.error(r.error)
      setPhotos(r.data.photos)
      setComments(r.data.comments as TaskThreadComment[])
    })
    return () => {
      alive = false
    }
  }, [task.id])

  const setStatus = (status: TaskStatus) =>
    start(async () => {
      const r = await setTaskStatusAction(task.id, status, true)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      if (r.data.panel) setComments(r.data.panel.comments as TaskThreadComment[])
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
            { label: 'Ngày giao', value: formatDateVN(dayVN(task.createdAt)) },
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
        <PlacesChecklist
          title="Vị trí cần làm"
          places={task.places}
          canEdit={task.canEdit}
          save={setTaskPlaceDoneAction}
        />
        {task.contacts.length > 0 && (
          <div className="space-y-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">Thợ, nhà cung cấp</h3>
            <div className="flex flex-wrap gap-1.5">
              {task.contacts.map((c) => (
                <ContactChip key={c.id} contact={c} />
              ))}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">Ảnh</h3>
          <AttachmentPhotos photos={photos} readOnly={!task.canEdit} onDeleted={() => void loadPhotos()} />
          <FileUpload
            ownerType="task_photo"
            ownerId={task.id}
            capture
            multiple
            label="Chụp hoặc tải ảnh"
            size="sm"
            variant="outline"
            onUploaded={() => void loadPhotos()}
          />
        </div>
        <TaskThread taskId={task.id} initial={comments} onPhotosChanged={loadPhotos} />
      </div>
    </FormDialog>
  )
}
