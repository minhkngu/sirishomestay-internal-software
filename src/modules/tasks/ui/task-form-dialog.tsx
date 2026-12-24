'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { MemberFields } from '@/components/member-fields'
import { OptionSelect } from '@/components/option-select'
import { PhotoField } from '@/components/photo-field'
import { PlacesField, type PlaceValue } from '@/components/places-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, type TaskPriority } from '../domain/constants'
import { todayVN } from '@/domain/dates'
import type { Place } from '@/domain/places'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { uploadOne } from '@/modules/platform/ui'
import { createTaskAction, updateTaskAction } from '../server/tasks/actions'

export type TaskFormValue = {
  id: string
  title: string
  description: string
  assigneeIds: string[]
  followerIds: string[]
  createdAt: string
  dueOn: string | null
  priority: string
  facilityId: string | null
  places: Place[]
  contacts: { id: string }[]
}

export type TaskFacilityOption = { id: string; name: string; commonLocations: string[] }
export type TaskRoomOption = { id: string; code: string; facilityId: string }

/**
 * Giao việc mới hoặc sửa việc đã giao. Form tự chứa: danh sách người, cơ sở, phòng và liên hệ do trang truyền vào.
 * Vị trí chỉ chọn được sau khi chọn cơ sở, chọn được nhiều phòng và khu chung.
 */
export function TaskFormDialog({
  task,
  people,
  currentUserId,
  facilities,
  rooms,
  contactOptions,
  open,
  onOpenChange,
}: {
  task?: TaskFormValue
  people: { id: string; name: string }[]
  currentUserId: string
  facilities: TaskFacilityOption[]
  rooms: TaskRoomOption[]
  /** Danh bạ để ghi thợ; `null` khi người dùng không xem được Liên hệ. */
  contactOptions: ContactOption[] | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [assigneeIds, setAssigneeIds] = useState<string[]>(task?.assigneeIds ?? [])
  const [followerIds, setFollowerIds] = useState<string[]>(task?.followerIds ?? [])
  const [assignedOn, setAssignedOn] = useState(() => (task ? todayVN(new Date(task.createdAt)) : todayVN()))
  const [dueOn, setDueOn] = useState(task?.dueOn ?? '')
  const [priority, setPriority] = useState<TaskPriority>((task?.priority as TaskPriority) ?? 'normal')
  const [facilityId, setFacilityId] = useState(task?.facilityId ?? '')
  const [places, setPlaces] = useState<PlaceValue[]>(
    () => task?.places.map((p) => ({ roomId: p.roomId ?? '', area: p.roomId ? '' : p.area })) ?? [],
  )
  const [contactIds, setContactIds] = useState<string[]>(() => task?.contacts.map((c) => c.id) ?? [])
  const [photos, setPhotos] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const submit = () =>
    start(async () => {
      const input = {
        title,
        description,
        assigneeIds,
        followerIds,
        assignedOn,
        dueOn: dueOn || null,
        priority,
        facilityId: facilityId || null,
        places: places.map((p) => ({ roomId: p.roomId || null, area: p.area })),
        ...(contactOptions ? { contactIds } : {}),
      }
      // Ảnh lỗi không làm mất việc đã tạo, chỉ báo để thêm lại trong chi tiết.
      let failed = 0
      if (task) {
        const r = await updateTaskAction(task.id, input)
        if (!r.ok) {
          setError(r.error)
          return
        }
      } else {
        const r = await createTaskAction(input)
        if (!r.ok) {
          setError(r.error)
          return
        }
        for (const photo of photos) {
          try {
            await uploadOne(photo, 'task_photo', r.data.id)
          } catch {
            failed += 1
          }
        }
      }
      if (failed > 0)
        toast.warning('Đã giao việc', {
          description: `${failed}/${photos.length} ảnh chưa tải lên được, thêm lại trong chi tiết công việc.`,
        })
      else toast.success(task ? 'Đã sửa công việc' : 'Đã giao việc')
      onOpenChange(false)
      router.refresh()
    })

  const facility = facilities.find((f) => f.id === facilityId)
  const changeFacility = (id: string) => {
    setFacilityId(id)
    setPlaces([])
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
        <MemberFields
          subject="việc"
          people={people}
          currentUserId={currentUserId}
          assigneeIds={assigneeIds}
          followerIds={followerIds}
          onAssigneesChange={setAssigneeIds}
          onFollowersChange={setFollowerIds}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <DateField
            id="task-assigned-on"
            label="Ngày giao"
            value={assignedOn}
            onValueChange={setAssignedOn}
            startYear={new Date().getFullYear() - 3}
            endYear={new Date().getFullYear()}
            maxDate={todayVN()}
            required
          />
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
        </div>
        {facilityId && (
          <PlacesField
            id="task-place"
            areas={facility?.commonLocations}
            rooms={rooms.filter((r) => r.facilityId === facilityId)}
            value={places}
            disabled={pending}
            onChange={setPlaces}
          />
        )}
        {contactOptions && (
          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium">Thợ, nhà cung cấp (không bắt buộc)</span>
            <ContactField
              options={contactOptions}
              value={contactIds}
              onChange={setContactIds}
              facilities={facilities}
              label="Chọn thợ, nhà cung cấp"
            />
          </div>
        )}
        {!task && (
          <PhotoField
            label="Ảnh (tuỳ chọn)"
            hint="Ảnh chỗ cần làm hoặc kết quả mẫu."
            files={photos}
            onChange={setPhotos}
            disabled={pending}
          />
        )}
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
