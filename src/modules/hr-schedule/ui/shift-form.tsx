'use client'
import { DateField } from '@/components/date-field'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isoToLocalDateTime, localTimeToIso } from '@/domain/hr-schedule'
import { deleteShiftAction, saveShiftAction } from '../actions'
import type { ShiftView } from '../index'
import { templateDateTimes, type ShiftTemplateOption } from '../domain/shift-template'

/** Biểu mẫu thêm, sửa, xoá ca; khung hộp thoại do nơi dùng quyết định. */
export function ShiftForm({
  shift,
  day,
  employees,
  templates = [],
  onDone,
}: {
  shift?: ShiftView
  day: string
  employees: { id: string; fullName: string }[]
  templates?: ShiftTemplateOption[]
  onDone: () => void
}) {
  const [employeeId, setEmployeeId] = useState(shift?.employeeId ?? employees[0]?.id ?? '')
  const [templateId, setTemplateId] = useState(shift?.templateId ?? '')
  const [start, setStart] = useState(shift ? isoToLocalDateTime(shift.startsAt) : `${day}T08:00`)
  const [end, setEnd] = useState(shift ? isoToLocalDateTime(shift.endsAt) : `${day}T17:00`)
  const [note, setNote] = useState(shift?.note ?? '')
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [pending, transition] = useTransition()
  const router = useRouter()
  const finish = (result: { ok: true } | { ok: false; error: string }) => {
    if (!result.ok) {
      setError(result.error)
      return
    }
    onDone()
    router.refresh()
  }
  const save = () =>
    transition(async () => {
      if (!start || !end) {
        setError('Nhập ngày giờ bắt đầu và kết thúc')
        return
      }
      let startsAt: string, endsAt: string
      try {
        startsAt = localTimeToIso(start.slice(0, 10), start.slice(11))
        endsAt = localTimeToIso(end.slice(0, 10), end.slice(11), true)
      } catch {
        setError('Nhập giờ theo dạng 00:00–23:59; giờ kết thúc có thể là 24:00')
        return
      }
      finish(
        await saveShiftAction({
          id: shift?.id,
          employeeId,
          templateId: templateId || null,
          startsAt,
          endsAt,
          note,
        }),
      )
    })
  const remove = () =>
    transition(async () => {
      if (shift) finish(await deleteShiftAction(shift.id))
    })
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="shift-employee">Nhân viên</Label>
        <OptionSelect
          id="shift-employee"
          ariaLabel="Nhân viên"
          value={employeeId}
          onValueChange={setEmployeeId}
          options={employees.map((employee) => ({ value: employee.id, label: employee.fullName }))}
          placeholder="Chọn nhân viên"
        />
        {employees.length === 0 && (
          <p className="mt-1 text-sm text-muted-foreground">
            Chưa có nhân viên chăm sóc khách hàng. Hãy thêm nhân viên trước khi phân ca.
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="shift-template">Mẫu ca</Label>
        <OptionSelect
          id="shift-template"
          ariaLabel="Mẫu ca"
          value={templateId}
          onValueChange={(value) => {
            setTemplateId(value)
            const template = templates.find((item) => item.id === value)
            if (template) {
              const times = templateDateTimes(start.slice(0, 10) || day, template)
              setStart(times.start)
              setEnd(times.end)
            }
          }}
          options={[
            { value: '', label: 'Tự nhập giờ' },
            ...templates.map((template) => ({
              value: template.id,
              label: `${template.name} · ${template.startTime}–${template.endTime}`,
            })),
          ]}
        />
        <p className="text-xs text-muted-foreground">
          {templates.length
            ? 'Chọn mẫu để điền nhanh, sau đó có thể sửa giờ.'
            : 'Chưa có mẫu ca. Thiết lập tại Cài đặt → Nhân sự.'}
        </p>
      </div>
      <fieldset className="space-y-3 rounded-xl border border-border bg-muted/20 px-3 pb-3 pt-2">
        <legend className="px-1 text-sm font-medium">Thời gian ca</legend>
        <div className="space-y-1.5">
          <Label htmlFor="shift-start">Bắt đầu</Label>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
            <DateField
              id="shift-start-date"
              ariaLabel="Ngày bắt đầu ca"
              value={start.slice(0, 10)}
              onValueChange={(next) => setStart(`${next}T${start.slice(11)}`)}
            />
            <Input
              id="shift-start"
              aria-label="Giờ bắt đầu ca"
              type="text"
              placeholder="HH:mm"
              maxLength={5}
              value={start.slice(11)}
              onChange={(e) => setStart(`${start.slice(0, 10)}T${e.target.value}`)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="shift-end">Kết thúc</Label>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
            <DateField
              id="shift-end-date"
              ariaLabel="Ngày kết thúc ca"
              value={end.slice(0, 10)}
              onValueChange={(next) => setEnd(`${next}T${end.slice(11)}`)}
            />
            <Input
              id="shift-end"
              aria-label="Giờ kết thúc ca"
              type="text"
              placeholder="HH:mm"
              maxLength={5}
              value={end.slice(11)}
              onChange={(e) => setEnd(`${end.slice(0, 10)}T${e.target.value}`)}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Nhập giờ 24 giờ, ví dụ 08:00 hoặc 17:30. Chọn ngày kết thúc kế tiếp nếu ca qua đêm.
        </p>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="shift-note">
          Ghi chú <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
        </Label>
        <Input
          id="shift-note"
          placeholder="Thêm ghi chú cho ca"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2 pt-1">
        <Button onClick={save} disabled={pending || !employeeId}>
          Lưu
        </Button>
        {shift && (
          <Button variant="destructive" disabled={pending} onClick={() => setConfirming(true)}>
            Xóa ca
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Xóa ca này khỏi lịch?"
        confirmLabel="Xoá"
        destructive
        onConfirm={remove}
      />
    </div>
  )
}
