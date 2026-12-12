'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { todayVN } from '@/domain/dates'
import { AttachmentPhotos, uploadOne } from '@/modules/platform/ui'
import {
  CORRECTION_KIND_LABELS,
  CORRECTION_KINDS,
  CORRECTION_MAX_PHOTOS,
  CORRECTION_OWNER,
  CORRECTION_STATUS_LABELS,
  dayTimesText,
  type CorrectionKind,
  type CorrectionStatus,
} from '../domain/correction'
import {
  cancelCorrectionAction,
  createCorrectionAction,
  getCorrectionDayAction,
  submitCorrectionAction,
} from '../server/corrections/actions'
import type { CorrectionDay, CorrectionItem } from '../server/corrections/service'
import { ShiftChoices } from './shift-choices'

const STATUS_TONE: Record<CorrectionStatus, string> = {
  draft: 'bg-muted text-muted-foreground',
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  approved: 'bg-primary/15 text-primary',
  rejected: 'bg-destructive/10 text-destructive',
}

const date = (value: string | null) => (value ? new Date(value) : null)

/** Ngày giờ đang ghi và đề nghị của một yêu cầu; dùng chung cho nhân viên và người duyệt. */
export function CorrectionSummary({ item }: { item: CorrectionItem }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="text-muted-foreground">
        Đang ghi: {dayTimesText(item.wrongDay, date(item.oldStart), date(item.oldEnd))}
      </p>
      <p className="font-medium">
        Đề nghị: {dayTimesText(item.day, date(item.actualStart), date(item.actualEnd))} · {item.shiftLabel}
      </p>
      <p>{item.reason}</p>
      {item.status === 'rejected' && <p className="text-destructive">Lý do từ chối: {item.rejectReason}</p>}
      <AttachmentPhotos photos={item.photoIds.map((id) => ({ id }))} readOnly compact />
    </div>
  )
}

function useDay(day: string) {
  const [loaded, setLoaded] = useState<{ day: string; data: CorrectionDay } | null>(null)
  useEffect(() => {
    if (!day) return
    let live = true
    void getCorrectionDayAction(day).then((r) => {
      if (live && r.ok) setLoaded({ day, data: r.data })
    })
    return () => {
      live = false
    }
  }, [day])
  return loaded?.day === day ? loaded.data : null
}

function CorrectionForm({ onDone }: { onDone: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const [kind, setKind] = useState<CorrectionKind>('wrong')
  const [wrongDay, setWrongDay] = useState(todayVN())
  const [day, setDay] = useState(todayVN())
  const [attendanceId, setAttendanceId] = useState('')
  const [choice, setChoice] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [reason, setReason] = useState('')
  const [photos, setPhotos] = useState<File[]>([])

  const wrong = useDay(kind === 'wrong' ? wrongDay : '')
  const target = useDay(day)
  const records = wrong?.records ?? []
  const record = records.find((r) => r.id === attendanceId) ?? (records.length === 1 ? records[0] : undefined)
  const options = target?.choices ?? []
  // Chọn sẵn khi chỉ có một ca được phân (hoặc chỉ có một lựa chọn).
  const assigned = options.filter((o) => o.assigned)
  const picked =
    options.find((o) => o.value === choice) ??
    (assigned.length === 1 ? assigned[0] : options.length === 1 ? options[0] : undefined)

  const changeDay = (value: string) => {
    setDay(value)
    setChoice('')
  }
  const choose = (value: string) => {
    setChoice(value)
    const option = options.find((o) => o.value === value)
    if (option) {
      setStartTime((current) => current || option.start)
      setEndTime((current) => current || option.end)
    }
  }

  const submit = () =>
    start(async () => {
      setError('')
      if (kind === 'wrong' && !record) return setError('Chọn bản ghi đang sai')
      if (!picked) return setError('Chọn ca làm')
      if (!startTime || !endTime) return setError('Nhập giờ vào và giờ ra đúng')
      if (!photos.length) return setError('Đính kèm ít nhất một ảnh')
      const created = await createCorrectionAction({
        kind,
        attendanceId: kind === 'wrong' ? record!.id : null,
        day,
        shiftId: picked.value.startsWith('s:') ? picked.id : null,
        templateId: picked.value.startsWith('t:') ? picked.id : null,
        startTime,
        endTime,
        reason,
      })
      if (!created.ok) return setError(created.error)
      const { id } = created.data
      try {
        for (const photo of photos) await uploadOne(photo, CORRECTION_OWNER, id)
        const sent = await submitCorrectionAction(id)
        if (!sent.ok) throw new Error(sent.error)
      } catch (e) {
        // Bỏ bản nháp để lần gửi sau không bị trùng.
        await cancelCorrectionAction(id)
        return setError(e instanceof Error ? e.message : 'Không gửi được yêu cầu')
      }
      toast.success('Đã gửi yêu cầu, chờ duyệt')
      router.refresh()
      onDone()
    })

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {CORRECTION_KINDS.map((k) => (
          <Button
            key={k}
            type="button"
            variant={kind === k ? 'default' : 'outline'}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {CORRECTION_KIND_LABELS[k]}
          </Button>
        ))}
      </div>
      {kind === 'wrong' && (
        <div className="space-y-2">
          <DateField
            id="correction-wrong-day"
            label="Ngày đang ghi sai"
            value={wrongDay}
            onValueChange={(value) => {
              setWrongDay(value)
              setAttendanceId('')
              changeDay(value)
            }}
          />
          {wrong && !records.length ? (
            <p className="text-sm text-muted-foreground">
              Ngày này chưa có bản ghi chấm công, hãy chọn “Thiếu chấm công”.
            </p>
          ) : records.length === 1 ? (
            <p className="text-sm text-muted-foreground">
              Đang ghi: {records[0].start || '--:--'} – {records[0].end || '--:--'}
            </p>
          ) : (
            records.length > 1 && (
              <OptionSelect
                ariaLabel="Bản ghi đang sai"
                placeholder="Chọn bản ghi đang sai"
                options={records.map((r) => ({
                  value: r.id,
                  label: `${r.start || '--:--'} – ${r.end || '--:--'}`,
                }))}
                value={attendanceId}
                onValueChange={setAttendanceId}
              />
            )
          )}
        </div>
      )}
      <DateField
        id="correction-day"
        label={kind === 'wrong' ? 'Ngày đúng' : 'Ngày bị thiếu'}
        value={day}
        onValueChange={changeDay}
      />
      <div className="space-y-2">
        <Label>Ca làm</Label>
        {target ? (
          <ShiftChoices
            items={options.map((o) => ({
              value: o.value,
              name: o.name,
              start: o.start,
              end: o.end,
              assigned: o.assigned,
            }))}
            value={picked?.value ?? null}
            onChange={choose}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Đang tải ca…</p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="correction-start">Giờ vào đúng</Label>
          <Input id="correction-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="correction-end">Giờ ra đúng</Label>
          <Input id="correction-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="correction-reason">Lý do</Label>
        <Textarea id="correction-reason" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="correction-photos">Ảnh minh chứng (bắt buộc, tối đa {CORRECTION_MAX_PHOTOS})</Label>
        <Input
          id="correction-photos"
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, CORRECTION_MAX_PHOTOS))}
        />
        {photos.length > 0 && <p className="text-sm text-muted-foreground">Đã chọn {photos.length} ảnh</p>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="button" disabled={pending} onClick={submit}>
          Gửi duyệt
        </Button>
      </div>
    </div>
  )
}

/** Nút xin sửa chấm công và các yêu cầu gần đây của chính nhân viên. */
export function CorrectionRequests({ items }: { items: CorrectionItem[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const cancel = (id: string) =>
    start(async () => {
      const result = await cancelCorrectionAction(id)
      if (!result.ok) return void toast.error(result.error)
      toast.success('Đã rút yêu cầu')
      router.refresh()
    })
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {items.length > 0 && <h2 className="font-semibold">Yêu cầu sửa chấm công</h2>}
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
          Yêu cầu sửa, bổ sung
        </Button>
      </div>
      {items.map((item) => (
        <article key={item.id} className="space-y-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">{CORRECTION_KIND_LABELS[item.kind]}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[item.status]}`}>
              {CORRECTION_STATUS_LABELS[item.status]}
            </span>
          </div>
          <CorrectionSummary item={item} />
          {item.status === 'pending' && (
            <div className="flex justify-end">
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => cancel(item.id)}>
                Rút yêu cầu
              </Button>
            </div>
          )}
        </article>
      ))}
      <FormDialog title="Yêu cầu sửa, bổ sung chấm công" open={open} onOpenChange={setOpen}>
        {open && <CorrectionForm onDone={() => setOpen(false)} />}
      </FormDialog>
    </section>
  )
}
