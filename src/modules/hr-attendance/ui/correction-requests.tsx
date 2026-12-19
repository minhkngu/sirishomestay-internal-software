'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { RequiredMark } from '@/components/required-mark'
import type { StatusTone } from '@/components/status-chip'
import { TimeField } from '@/components/time-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { todayVN } from '@/domain/dates'
import { AttachmentPhotos, MAX_IMAGE_BYTES, uploadOne } from '@/modules/platform/ui'
import {
  CORRECTION_KIND_LABELS,
  CORRECTION_KINDS,
  CORRECTION_MAX_PHOTOS,
  CORRECTION_OWNER,
  dayTimesText,
  requestedTimesText,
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

export const STATUS_TONE: Record<CorrectionStatus, StatusTone> = {
  draft: 'muted',
  pending: 'warn',
  approved: 'ok',
  rejected: 'danger',
}

const MAX_PHOTO_MB = MAX_IMAGE_BYTES / 1024 / 1024

const date = (value: string | null) => (value ? new Date(value) : null)

/** Ngày giờ đang ghi và đề nghị của một yêu cầu; dùng chung cho nhân viên và người duyệt. */
export function CorrectionSummary({ item }: { item: CorrectionItem }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="text-muted-foreground">
        Đang ghi: {dayTimesText(item.wrongDay, date(item.oldStart), date(item.oldEnd))}
      </p>
      <p className="font-medium">
        Đề nghị: {requestedTimesText(item.kind, item.day, date(item.actualStart), date(item.actualEnd))} ·{' '}
        {item.shiftLabel}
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
  const photoInput = useRef<HTMLInputElement>(null)
  /**
   * Đọc ảnh vào bộ nhớ ngay lúc chọn: điện thoại hay mất quyền đọc tệp gốc (ảnh chưa tải về từ Google Ảnh, iCloud, ảnh tạm
   * của camera) nên để tới lúc bấm gửi thì lỗi mới hiện, khi yêu cầu đã tạo xong.
   */
  async function pickPhotos(chosen: File[]) {
    setError('')
    const kept: File[] = []
    const unreadable: string[] = []
    const tooBig: string[] = []
    for (const file of chosen.slice(0, CORRECTION_MAX_PHOTOS)) {
      // Chặn ngay lúc chọn thay vì để tới khi bấm gửi mới báo lỗi.
      if (file.size > MAX_IMAGE_BYTES) {
        tooBig.push(file.name || 'ảnh')
        continue
      }
      try {
        kept.push(new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified }))
      } catch {
        unreadable.push(file.name || 'ảnh')
      }
    }
    setPhotos(kept)
    const problems: string[] = []
    if (tooBig.length) problems.push(`${tooBig.join(', ')} nặng quá ${MAX_PHOTO_MB} MB, hãy chọn ảnh nhẹ hơn.`)
    if (unreadable.length)
      problems.push(
        `Không đọc được ${unreadable.join(', ')}. Ảnh có thể chưa tải về máy: hãy tải về rồi chọn lại, hoặc chụp mới.`,
      )
    if (problems.length) setError(problems.join(' '))
    // Bỏ lựa chọn cũ trong ô chọn tệp để chọn lại cùng ảnh sau khi đã sửa vẫn nhận.
    if (kept.length !== chosen.length && photoInput.current) photoInput.current.value = ''
  }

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
    // Thiếu chấm công thì điền sẵn giờ của ca. Sai giờ thì để trống, nhân viên chỉ nhập mốc cần sửa.
    if (option && kind === 'missing') {
      setStartTime((current) => current || option.start)
      setEndTime((current) => current || option.end)
    }
  }

  const submit = () =>
    start(async () => {
      setError('')
      if (kind === 'wrong' && !record) return setError('Chọn bản ghi đang sai')
      if (!picked) return setError('Chọn ca làm')
      if (!startTime && !endTime) return setError('Nhập giờ vào hoặc giờ ra đúng')
      if (!reason.trim()) return setError('Nhập lý do')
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
      <p className="text-xs text-muted-foreground">
        <span aria-hidden className="text-destructive">
          *
        </span>{' '}
        là mục bắt buộc
      </p>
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
            required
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
        required
        value={day}
        onValueChange={changeDay}
      />
      <div className="space-y-2">
        <Label>
          Ca làm
          <RequiredMark />
        </Label>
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
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="correction-start">
              Giờ vào đúng
              <RequiredMark />
            </Label>
            <TimeField id="correction-start" ariaLabel="Giờ vào đúng" value={startTime} onValueChange={setStartTime} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="correction-end">
              Giờ ra đúng
              <RequiredMark />
            </Label>
            <TimeField
              id="correction-end"
              ariaLabel="Giờ ra đúng"
              value={endTime}
              onValueChange={setEndTime}
              allowEndOfDay
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Cần nhập ít nhất một trong hai (giờ vào hoặc giờ ra).{' '}
          {kind === 'wrong' ? 'Ô bỏ trống giữ nguyên giờ đang ghi.' : 'Ô bỏ trống thì để trống.'}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="correction-reason">
          Lý do
          <RequiredMark />
        </Label>
        <Textarea id="correction-reason" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="correction-photos">
          Ảnh minh chứng (tối đa {CORRECTION_MAX_PHOTOS} ảnh, mỗi ảnh không quá {MAX_PHOTO_MB} MB)
          <RequiredMark />
        </Label>
        <Input
          id="correction-photos"
          ref={photoInput}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => void pickPhotos(Array.from(e.target.files ?? []))}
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

/** Nút xin sửa chấm công; yêu cầu đã gửi xem ở trang Duyệt, mục Lịch sử. */
export function CorrectionRequests() {
  const [open, setOpen] = useState(false)
  return (
    <section className="flex justify-end">
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        Yêu cầu sửa, bổ sung
      </Button>
      <FormDialog title="Yêu cầu sửa, bổ sung chấm công" open={open} onOpenChange={setOpen}>
        {open && <CorrectionForm onDone={() => setOpen(false)} />}
      </FormDialog>
    </section>
  )
}
