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
import { todayVN } from '@/domain/dates'
import { INTERVAL_UNIT_LABELS, SCHEDULE_MODE_LABELS, type IntervalUnit, type ScheduleMode } from '../domain/due-date'
import { createJobAction, updateJobAction } from '../server/jobs/actions'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { Segmented } from './segmented'

export type JobFormValue = {
  id: string
  name: string
  facilityId: string
  roomId: string | null
  assetId?: string | null
  intervalValue: number
  intervalUnit: IntervalUnit
  scheduleMode: ScheduleMode
  anchorDate: string
  note: string
  /** Người liên hệ phụ trách việc (id liên hệ). */
  contactIds?: string[]
}

const MODE_HELP: Record<ScheduleMode, string> = {
  from_completion: 'Hạn kế tiếp = ngày làm xong cộng chu kỳ. Làm trễ thì hạn lùi theo.',
  fixed: 'Hạn nằm cố định theo lịch từ ngày bắt đầu. Làm trễ không đẩy lịch, không dồn nợ.',
}

export function JobFormDialog({
  job,
  facilities,
  rooms,
  assetOptions = [],
  initialFacilityId,
  initialRoomId,
  contactOptions = null,
  open,
  onOpenChange,
}: {
  job?: JobFormValue
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  assetOptions?: { id: string; code: string; name: string; facilityId: string }[]
  initialFacilityId?: string
  initialRoomId?: string
  /** null: người dùng không có quyền Liên hệ, ẩn ô người liên hệ. */
  contactOptions?: ContactOption[] | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [name, setName] = useState(job?.name ?? '')
  const [facilityId, setFacilityId] = useState(job?.facilityId ?? initialFacilityId ?? facilities[0]?.id ?? '')
  const [roomId, setRoomId] = useState(job?.roomId ?? initialRoomId ?? '')
  const [assetId, setAssetId] = useState(job?.assetId ?? '')
  const [value, setValue] = useState(String(job?.intervalValue ?? 3))
  const [unit, setUnit] = useState<IntervalUnit>(job?.intervalUnit ?? 'month')
  const [mode, setMode] = useState<ScheduleMode>(job?.scheduleMode ?? 'from_completion')
  const [anchor, setAnchor] = useState(job?.anchorDate ?? todayVN())
  const [note, setNote] = useState(job?.note ?? '')
  const [contactIds, setContactIds] = useState<string[]>(job?.contactIds ?? [])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const roomOptions = rooms.filter((r) => r.facilityId === facilityId)
  const facAssets = assetOptions.filter((a) => a.facilityId === facilityId)

  const submit = () =>
    start(async () => {
      const input = {
        name,
        facilityId,
        roomId: roomId || null,
        assetId: assetId || null,
        intervalValue: Number(value),
        intervalUnit: unit,
        scheduleMode: mode,
        anchorDate: anchor,
        note,
        ...(contactOptions ? { contactIds } : {}),
      }
      const r = job ? await updateJobAction(job.id, input) : await createJobAction(input)
      if (!r.ok) return void setError(r.error)
      toast.success(job ? 'Đã sửa việc' : 'Đã thêm việc')
      onOpenChange(false)
      router.refresh()
    })

  return (
    <FormDialog
      title={job ? 'Sửa việc định kỳ' : 'Thêm việc định kỳ'}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="job-name">Tên việc</Label>
          <Input
            id="job-name"
            value={name}
            placeholder="Ví dụ: Vệ sinh máy lạnh"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="job-facility">Toà</Label>
            <OptionSelect
              id="job-facility"
              value={facilityId}
              onValueChange={(v) => {
                setFacilityId(v)
                setRoomId('')
                setAssetId('')
              }}
              options={facilities.map((f) => ({ value: f.id, label: f.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="job-room">Phòng</Label>
            <OptionSelect
              id="job-room"
              value={roomId}
              onValueChange={setRoomId}
              options={[
                { value: '', label: 'Cả toà' },
                ...roomOptions.map((r) => ({ value: r.id, label: `Phòng ${r.code}` })),
              ]}
            />
          </div>
        </div>
        {facAssets.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="job-asset">Thiết bị / Hạ tầng (tuỳ chọn)</Label>
            <OptionSelect
              id="job-asset"
              value={assetId}
              onValueChange={setAssetId}
              options={[
                { value: '', label: 'Không gắn thiết bị cụ thể' },
                ...facAssets.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="job-interval">Chu kỳ</Label>
          <div className="grid grid-cols-[6rem_1fr] gap-2">
            <Input
              id="job-interval"
              inputMode="numeric"
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
            />
            <OptionSelect
              ariaLabel="Đơn vị chu kỳ"
              value={unit}
              onValueChange={(v) => setUnit(v as IntervalUnit)}
              options={(Object.keys(INTERVAL_UNIT_LABELS) as IntervalUnit[]).map((u) => ({
                value: u,
                label: `${INTERVAL_UNIT_LABELS[u]} một lần`,
              }))}
            />
          </div>
        </div>
        {facAssets.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="job-asset">Thiết bị / Hạ tầng (tuỳ chọn)</Label>
            <OptionSelect
              id="job-asset"
              value={assetId}
              onValueChange={setAssetId}
              options={[
                { value: '', label: 'Không gắn thiết bị cụ thể' },
                ...facAssets.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <span className="text-[13px] font-medium">Cách tính hạn</span>
          <Segmented
            ariaLabel="Cách tính hạn"
            value={mode}
            onChange={setMode}
            options={(Object.keys(SCHEDULE_MODE_LABELS) as ScheduleMode[]).map((m) => ({
              value: m,
              label: SCHEDULE_MODE_LABELS[m],
            }))}
          />
          <p className="text-xs text-muted-foreground">{MODE_HELP[mode]}</p>
        </div>
        <DateField
          id="job-anchor"
          label={mode === 'fixed' ? 'Ngày bắt đầu' : 'Hạn đầu tiên'}
          value={anchor}
          onValueChange={setAnchor}
        />
        {contactOptions && (
          <div className="space-y-1.5">
            <span className="text-[13px] font-medium">Người liên hệ (thợ, nhà cung cấp)</span>
            <ContactField
              options={contactOptions}
              value={contactIds}
              onChange={setContactIds}
              facilities={facilities}
              label="Chọn người liên hệ"
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="job-note">Ghi chú</Label>
          <Input id="job-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || name.trim() === '' || !facilityId || !Number(value)}>
            {job ? 'Lưu' : 'Thêm việc'}
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
