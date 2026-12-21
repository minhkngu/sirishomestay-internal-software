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
import { RequiredMark } from '@/components/required-mark'
import { Textarea } from '@/components/ui/textarea'
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, type TaskPriority } from '../domain/constants'
import { areaValue, COMMON_AREA_SUGGESTIONS, parseLocationValue } from '@/domain/location-areas'
import { createTaskAction, updateTaskAction } from '../server/tasks/actions'
import { TaskPeopleField } from './task-people-field'

export type TaskFormValue = {
  id: string
  title: string
  description: string
  assigneeIds: string[]
  followerIds: string[]
  dueOn: string | null
  priority: string
  facilityId: string | null
  roomId: string | null
  locationArea: string
}

export type TaskFacilityOption = { id: string; name: string; commonLocations: string[] }
export type TaskRoomOption = { id: string; code: string; facilityId: string }

/**
 * Giao việc mới hoặc sửa việc đã giao. Form tự chứa: danh sách người, cơ sở và phòng do trang truyền vào.
 * Vị trí chỉ chọn được sau khi chọn cơ sở: một phòng của cơ sở, hoặc một vị trí khu chung.
 */
export function TaskFormDialog({
  task,
  people,
  facilities,
  rooms,
  open,
  onOpenChange,
}: {
  task?: TaskFormValue
  people: { id: string; name: string }[]
  facilities: TaskFacilityOption[]
  rooms: TaskRoomOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [assigneeIds, setAssigneeIds] = useState<string[]>(task?.assigneeIds ?? [])
  const [followerIds, setFollowerIds] = useState<string[]>(task?.followerIds ?? [])
  const [dueOn, setDueOn] = useState(task?.dueOn ?? '')
  const [priority, setPriority] = useState<TaskPriority>((task?.priority as TaskPriority) ?? 'normal')
  const [facilityId, setFacilityId] = useState(task?.facilityId ?? '')
  const [roomId, setRoomId] = useState(task?.roomId ?? '')
  const [area, setArea] = useState(task?.locationArea ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const submit = () =>
    start(async () => {
      const input = {
        title,
        description,
        assigneeIds,
        followerIds,
        dueOn: dueOn || null,
        priority,
        facilityId: facilityId || null,
        roomId: roomId || null,
        locationArea: roomId ? '' : area,
      }
      const r = task ? await updateTaskAction(task.id, input) : await createTaskAction(input)
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success(task ? 'Đã sửa công việc' : 'Đã giao việc')
      onOpenChange(false)
      router.refresh()
    })

  const facility = facilities.find((f) => f.id === facilityId)
  const areas = [
    ...new Set([
      ...(facility && facility.commonLocations.length > 0 ? facility.commonLocations : COMMON_AREA_SUGGESTIONS),
      ...(area ? [area] : []),
    ]),
  ]
  const placeValue = roomId ? `room:${roomId}` : area ? areaValue(facilityId, area) : ''
  const changeFacility = (id: string) => {
    setFacilityId(id)
    setRoomId('')
    setArea('')
  }
  const changePlace = (value: string) => {
    if (!value) {
      setRoomId('')
      setArea('')
      return
    }
    const picked = parseLocationValue(value)
    setRoomId(picked.kind === 'room' ? picked.id : '')
    setArea(picked.kind === 'room' ? '' : picked.area)
  }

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
            <Label>
              Người thực hiện <RequiredMark />
            </Label>
            <TaskPeopleField
              label="Chọn người thực hiện"
              options={people}
              value={assigneeIds}
              taken={followerIds}
              onChange={setAssigneeIds}
            />
            <p className="text-xs text-muted-foreground">
              Làm việc, đổi trạng thái; sửa, xoá việc và đổi người như admin.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Người theo dõi</Label>
            <TaskPeopleField
              label="Chọn người theo dõi"
              options={people}
              value={followerIds}
              taken={assigneeIds}
              onChange={setFollowerIds}
            />
            <p className="text-xs text-muted-foreground">
              Chỉ xem việc và bình luận, không sửa hay đổi trạng thái được.
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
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
              onValueChange={changeFacility}
              options={[
                { value: '', label: 'Không gắn cơ sở' },
                ...facilities.map((f) => ({ value: f.id, label: f.name })),
              ]}
            />
          </div>
          {facilityId && (
            <div className="space-y-1.5">
              <Label htmlFor="task-place">Phòng, vị trí (không bắt buộc)</Label>
              <OptionSelect
                id="task-place"
                value={placeValue}
                onValueChange={changePlace}
                options={[
                  { value: '', label: 'Không chọn vị trí' },
                  ...areas.map((a) => ({ value: areaValue(facilityId, a), label: a })),
                  ...rooms
                    .filter((r) => r.facilityId === facilityId)
                    .map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
                ]}
              />
            </div>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || title.trim() === '' || assigneeIds.length === 0}>
            {task ? 'Lưu' : 'Giao việc'}
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
