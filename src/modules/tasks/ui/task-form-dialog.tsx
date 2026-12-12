'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, type TaskPriority } from '../domain/constants'
import { createTaskAction, updateTaskAction } from '../server/tasks/actions'

export type TaskFormValue = {
  id: string
  title: string
  description: string
  assigneeId: string
  dueOn: string | null
  priority: string
  facilityId: string | null
}

/** Giao việc mới hoặc sửa việc đã giao. Form tự chứa: danh sách người nhận và cơ sở do trang truyền vào. */
export function TaskFormDialog({
  task,
  assignees,
  facilities,
  open,
  onOpenChange,
}: {
  task?: TaskFormValue
  assignees: { id: string; name: string }[]
  facilities: { id: string; name: string }[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? '')
  const [dueOn, setDueOn] = useState(task?.dueOn ?? '')
  const [priority, setPriority] = useState<TaskPriority>((task?.priority as TaskPriority) ?? 'normal')
  const [facilityId, setFacilityId] = useState(task?.facilityId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const submit = () =>
    start(async () => {
      const input = { title, description, assigneeId, dueOn: dueOn || null, priority, facilityId: facilityId || null }
      const r = task ? await updateTaskAction(task.id, input) : await createTaskAction(input)
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success(task ? 'Đã sửa công việc' : 'Đã giao việc')
      onOpenChange(false)
      router.refresh()
    })

  return (
    <FormDialog title={task ? 'Sửa công việc' : 'Giao việc'} open={open} onOpenChange={onOpenChange} size="md">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="task-title">Việc cần làm</Label>
          <Input
            id="task-title"
            value={title}
            maxLength={200}
            placeholder="Ví dụ: Kiểm tra bình chữa cháy toà A"
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-desc">Mô tả</Label>
          <Textarea
            id="task-desc"
            rows={3}
            value={description}
            maxLength={4000}
            placeholder="Yêu cầu cụ thể, kết quả cần có…"
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="task-assignee">Người thực hiện</Label>
            <OptionSelect
              id="task-assignee"
              value={assigneeId}
              onValueChange={setAssigneeId}
              placeholder="Chọn nhân viên"
              options={assignees.map((a) => ({ value: a.id, label: a.name }))}
            />
          </div>
          <DateField id="task-due" label="Hạn hoàn thành" value={dueOn} onValueChange={setDueOn} clearable />
          <div className="space-y-1.5">
            <Label htmlFor="task-priority">Mức ưu tiên</Label>
            <OptionSelect
              id="task-priority"
              value={priority}
              onValueChange={(v) => setPriority(v as TaskPriority)}
              options={TASK_PRIORITIES.map((p) => ({ value: p, label: TASK_PRIORITY_LABELS[p] }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="task-facility">Cơ sở (không bắt buộc)</Label>
            <OptionSelect
              id="task-facility"
              value={facilityId}
              onValueChange={setFacilityId}
              options={[
                { value: '', label: 'Không gắn cơ sở' },
                ...facilities.map((f) => ({ value: f.id, label: f.name })),
              ]}
            />
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || title.trim() === '' || !assigneeId}>
            {task ? 'Lưu' : 'Giao việc'}
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
