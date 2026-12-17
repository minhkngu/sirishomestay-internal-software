'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { formatDateVN, todayVN } from '@/domain/dates'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { uploadOne } from '@/modules/platform/ui'
import { nextDueOn, type IntervalUnit, type ScheduleMode } from '../domain/due-date'
import { logJobDoneAction } from '../server/jobs/actions'
import { RoomChecklist } from './room-checklist'
import { Segmented } from './segmented'

export type LogJob = {
  id: string
  name: string
  facilityId: string
  intervalValue: number
  intervalUnit: IntervalUnit
  scheduleMode: ScheduleMode
  anchorDate: string
  doneDates: string[]
  jobRooms: { id: string; code: string }[]
  doneRoomIds: string[]
  nextDueOn: string
  /** Người liên hệ phụ trách việc: là mặc định khi ghi người làm là người ngoài. */
  contacts?: { id: string }[]
}
type Who = 'me' | 'staff' | 'outside'

/** Ghi một lần đã làm: ngày, người làm, giá, ảnh xác minh, ghi chú; xem trước hạn kế tiếp. */
export function LogDoneDialog({
  job,
  staff,
  contactOptions,
  facilities,
  userId,
  open,
  onOpenChange,
  onDone,
}: {
  job: LogJob
  staff: { id: string; name: string }[]
  /** null: người dùng không có quyền Liên hệ, ẩn lựa chọn "Người ngoài". */
  contactOptions: ContactOption[] | null
  facilities: { id: string; name: string }[]
  userId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone?: () => void
}) {
  const router = useRouter()
  const [date, setDate] = useState(todayVN())
  const defaultContacts = (job.contacts ?? []).map((c) => c.id)
  const [who, setWho] = useState<Who>(defaultContacts.length && contactOptions ? 'outside' : 'me')
  const [staffId, setStaffId] = useState('')
  const [contactIds, setContactIds] = useState<string[]>(contactOptions ? defaultContacts : [])
  const [roomIds, setRoomIds] = useState<string[]>([])
  const [cost, setCost] = useState('')
  const [note, setNote] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])

  const remaining = job.jobRooms.filter((r) => !job.doneRoomIds.includes(r.id))
  const doneBefore = job.jobRooms.filter((r) => job.doneRoomIds.includes(r.id))
  const left = remaining.filter((r) => !roomIds.includes(r.id)).length
  const preview = nextDueOn(
    {
      interval: { value: job.intervalValue, unit: job.intervalUnit },
      scheduleMode: job.scheduleMode,
      anchorDate: job.anchorDate,
    },
    [...job.doneDates, date],
  )
  const whoOptions: { value: Who; label: string }[] = [
    { value: 'me', label: 'Tôi' },
    { value: 'staff', label: 'Nhân viên khác' },
    ...(contactOptions ? [{ value: 'outside' as Who, label: 'Người ngoài' }] : []),
  ]
  const roomsOk = job.jobRooms.length === 0 || roomIds.length > 0
  const ready = who === 'me' || (who === 'staff' && !!staffId) || (who === 'outside' && contactIds.length > 0)

  const submit = () =>
    start(async () => {
      const r = await logJobDoneAction({
        jobId: job.id,
        doneOn: date,
        doneByUserId: who === 'me' ? userId : who === 'staff' ? staffId : null,
        contactIds: who === 'outside' ? contactIds : [],
        roomIds,
        cost: cost === '' ? null : Number(cost),
        note,
      })
      if (!r.ok) return void setError(r.error)
      const failed = (
        await Promise.allSettled(files.map((f) => uploadOne(f, 'maintenance_log_photo', r.data.logId)))
      ).filter((x) => x.status === 'rejected').length
      toast.success(
        'Đã ghi',
        failed ? { description: `${failed} ảnh chưa tải lên được, thêm lại ở lịch sử.` } : undefined,
      )
      onOpenChange(false)
      onDone?.()
      router.refresh()
    })

  return (
    <FormDialog title="Ghi đã làm" description={job.name} open={open} onOpenChange={onOpenChange} size="sm">
      <div className="space-y-4">
        <DateField id="log-date" label="Ngày làm" value={date} onValueChange={setDate} />
        {job.jobRooms.length > 0 && (
          <RoomChecklist
            label="Phòng đã làm xong"
            hint={doneBefore.length ? `Đã làm trước đó: ${doneBefore.map((r) => r.code).join(', ')}` : undefined}
            rooms={remaining}
            value={roomIds}
            onChange={setRoomIds}
          />
        )}
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium">Người làm</span>
          <Segmented ariaLabel="Người làm" value={who} onChange={setWho} options={whoOptions} />
          {who === 'staff' && (
            <OptionSelect
              ariaLabel="Nhân viên"
              value={staffId}
              onValueChange={setStaffId}
              placeholder="Chọn nhân viên"
              options={staff.map((s) => ({ value: s.id, label: s.name }))}
            />
          )}
          {who === 'outside' && contactOptions && (
            <ContactField
              options={contactOptions}
              value={contactIds}
              onChange={setContactIds}
              facilities={facilities}
              label="Chọn người ngoài"
            />
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="log-cost">Giá (nếu có)</Label>
          <MoneyInput id="log-cost" value={cost} onValueChange={setCost} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium">Ảnh xác minh</span>
          <div className="flex flex-wrap gap-2">
            {previews.map((src, i) => (
              <div key={src} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`Ảnh ${i + 1}`}
                  className="size-16 rounded-lg border border-border/70 object-cover"
                />
                <RowRemoveButton
                  label={`Bỏ ảnh ${i + 1}`}
                  onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                  className="absolute -top-1.5 -right-1.5 rounded-full border border-border bg-background p-0.5"
                />
              </div>
            ))}
            <label className="flex size-16 cursor-pointer items-center justify-center rounded-lg border border-dashed border-border/80 text-center text-xs text-muted-foreground hover:bg-muted/40 focus-within:ring-2 focus-within:ring-ring/50">
              Thêm ảnh
              <input
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="sr-only"
                onChange={(e) => {
                  setFiles((cur) => [...cur, ...Array.from(e.target.files ?? [])])
                  e.target.value = ''
                }}
              />
            </label>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="log-note">Ghi chú</Label>
          <Input id="log-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
          {left > 0 ? `Còn ${left} phòng chưa làm, hạn vẫn là ` : 'Hạn kế tiếp: '}
          <span className="font-medium tabular-nums">{formatDateVN(left > 0 ? job.nextDueOn : preview)}</span>
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || !ready || !roomsOk}>
            Ghi đã làm
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
