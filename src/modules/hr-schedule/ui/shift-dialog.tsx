'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { VN_TIME_ZONE } from '@/domain/dates'
import { deleteShiftAction, saveShiftAction } from '../actions'
import { localDateTimeToIso } from '@/domain/hr-schedule'
import type { ShiftView } from '../index'

function localTime(value: string): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: VN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date(value))
    .replace(' ', 'T')
}
export function ShiftDialog({
  shift,
  day,
  employees,
  onClose,
}: {
  shift?: ShiftView
  day: string
  employees: { id: string; fullName: string }[]
  onClose: () => void
}) {
  const [employeeId, setEmployeeId] = useState(shift?.employeeId ?? employees[0]?.id ?? '')
  const [start, setStart] = useState(shift ? localTime(shift.startsAt) : `${day}T08:00`)
  const [end, setEnd] = useState(shift ? localTime(shift.endsAt) : `${day}T17:00`)
  const [note, setNote] = useState(shift?.note ?? '')
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const save = () =>
    transition(async () => {
      if (!start || !end) {
        setError('Nhập ngày giờ bắt đầu và kết thúc')
        return
      }
      const result = await saveShiftAction({
        id: shift?.id,
        employeeId,
        startsAt: localDateTimeToIso(start),
        endsAt: localDateTimeToIso(end),
        note,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
      router.refresh()
    })
  const remove = () =>
    transition(async () => {
      if (!shift || !window.confirm('Xóa ca này khỏi lịch?')) return
      const result = await deleteShiftAction(shift.id)
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
      router.refresh()
    })
  return (
    <FormDialog
      title={shift ? 'Sửa ca' : 'Thêm ca'}
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="sm"
    >
      <div className="space-y-3">
        <div>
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
              Chưa có hồ sơ nhân viên. Hãy thêm nhân viên trước khi phân ca.
            </p>
          )}
        </div>
        <div>
          <Label htmlFor="shift-start">Bắt đầu</Label>
          <Input id="shift-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="shift-end">Kết thúc</Label>
          <Input id="shift-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="shift-note">Ghi chú</Label>
          <Input id="shift-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button onClick={save} disabled={pending || !employeeId}>
            Lưu
          </Button>
          {shift && (
            <Button variant="destructive" disabled={pending} onClick={remove}>
              Xóa ca
            </Button>
          )}
        </div>
      </div>
    </FormDialog>
  )
}
