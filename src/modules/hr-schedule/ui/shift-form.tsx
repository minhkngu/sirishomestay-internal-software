'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isoToLocalDateTime, localDateTimeToIso } from '@/domain/hr-schedule'
import { deleteShiftAction, saveShiftAction } from '../actions'
import type { ShiftView } from '../index'

/** Biểu mẫu thêm, sửa, xoá ca; khung hộp thoại do nơi dùng quyết định. */
export function ShiftForm({
  shift,
  day,
  employees,
  onDone,
}: {
  shift?: ShiftView
  day: string
  employees: { id: string; fullName: string }[]
  onDone: () => void
}) {
  const [employeeId, setEmployeeId] = useState(shift?.employeeId ?? employees[0]?.id ?? '')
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
      finish(
        await saveShiftAction({
          id: shift?.id,
          employeeId,
          startsAt: localDateTimeToIso(start),
          endsAt: localDateTimeToIso(end),
          note,
        }),
      )
    })
  const remove = () =>
    transition(async () => {
      if (shift) finish(await deleteShiftAction(shift.id))
    })
  return (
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
            Chưa có nhân viên chăm sóc khách hàng. Hãy thêm nhân viên trước khi phân ca.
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
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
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
