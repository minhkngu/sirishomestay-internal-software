'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { DateField } from '@/components/date-field'
import { DeleteButton } from '@/components/delete-button'
import { FormDialog } from '@/components/form-dialog'
import { EmptyState } from '@/components/list/empty-state'
import { MonthSwitcher } from '@/components/list/month-switcher'
import { PageHeader } from '@/components/list/page-header'
import { OptionSelect } from '@/components/option-select'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateVN } from '@/domain/dates'
import { NOTICE_OPTIONS } from '@/domain/hr-labels'
import type { EmployeeOption } from '@/modules/hr'
import { deleteAttendanceAction, saveAttendanceAction } from '../actions'
import type { AttendanceRecord } from '../index'

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy']
const weekdayOf = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]

/** Theo dõi ngày nghỉ của buồng phòng theo tháng; tiền cộng, trừ xem ở Bảng lương. */
export function LeaveList({
  month,
  records,
  employees,
  canEdit,
}: {
  month: string
  records: AttendanceRecord[]
  employees: EmployeeOption[]
  canEdit: boolean
}) {
  // `null`: đóng; `'new'`: thêm mới; còn lại là bản ghi đang sửa.
  const [editing, setEditing] = useState<AttendanceRecord | 'new' | null>(null)
  const name = (id: string) => employees.find((employee) => employee.id === id)?.fullName ?? ''
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ngày nghỉ buồng phòng"
        action={
          canEdit ? (
            <Button disabled={employees.length === 0} onClick={() => setEditing('new')}>
              Thêm ngày nghỉ
            </Button>
          ) : undefined
        }
      />
      <MonthSwitcher month={month} basePath="/hr/leaves" />
      {records.length === 0 ? (
        <EmptyState title="Không có ngày nghỉ nào trong tháng" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ngày</TableHead>
                <TableHead>Nhân viên</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Ghi chú</TableHead>
                {canEdit && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums">
              {records.map((record) => (
                <TableRow key={record.id}>
                  <TableCell>
                    {formatDateVN(record.day)}
                    <span className="block text-xs text-muted-foreground">{weekdayOf(record.day)}</span>
                  </TableCell>
                  <TableCell className="font-medium">{name(record.employeeId)}</TableCell>
                  <TableCell>{NOTICE_OPTIONS[record.noNotice ? 1 : 0].label}</TableCell>
                  <TableCell className="whitespace-normal">{record.note || '—'}</TableCell>
                  {canEdit && (
                    <TableCell>
                      <RowActions>
                        <RowEditButton label="Sửa ngày nghỉ" onClick={() => setEditing(record)} />
                        <DeleteButton
                          label="Xoá ngày nghỉ"
                          title="Xoá ngày nghỉ này?"
                          description={`${name(record.employeeId)}, ngày ${formatDateVN(record.day)}.`}
                          action={() => deleteAttendanceAction(record.id)}
                        />
                      </RowActions>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {editing && (
        <LeaveDialog
          month={month}
          employees={employees}
          record={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function LeaveDialog({
  month,
  employees,
  record,
  onClose,
}: {
  month: string
  employees: EmployeeOption[]
  record?: AttendanceRecord
  onClose: () => void
}) {
  const [employeeId, setEmployeeId] = useState(record?.employeeId ?? employees[0]?.id ?? '')
  const [day, setDay] = useState(record?.day ?? `${month}-01`)
  const [noNotice, setNoNotice] = useState(record?.noNotice ?? false)
  // Bản ghi nghỉ có lương cũ giữ nguyên loại khi sửa.
  const kind = record?.kind ?? 'unpaid_leave'
  const [note, setNote] = useState(record?.note ?? '')
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const submit = () =>
    transition(async () => {
      const result = await saveAttendanceAction({
        id: record?.id,
        employeeId,
        shiftId: record?.shiftId ?? null,
        day,
        kind,
        noNotice: kind === 'unpaid_leave' && noNotice,
        actualStart: null,
        actualEnd: null,
        unpaidBreaks: [],
        note,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
      router.refresh()
    })
  return (
    <FormDialog
      open
      title={record ? 'Sửa ngày nghỉ' : 'Thêm ngày nghỉ'}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="sm"
    >
      <div className="space-y-3">
        {record ? (
          <p className="text-sm text-muted-foreground">
            {employees.find((e) => e.id === record.employeeId)?.fullName}, ngày {formatDateVN(record.day)}. Muốn đổi
            người hoặc ngày thì xoá rồi thêm lại.
          </p>
        ) : (
          <>
            <div>
              <Label htmlFor="leave-employee">Nhân viên</Label>
              <OptionSelect
                id="leave-employee"
                ariaLabel="Nhân viên"
                value={employeeId}
                onValueChange={setEmployeeId}
                options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
              />
            </div>
            <DateField id="leave-day" label="Ngày nghỉ" value={day} onValueChange={setDay} />
          </>
        )}
        {kind === 'unpaid_leave' && (
          <div>
            <Label htmlFor="leave-notice">Loại</Label>
            <OptionSelect
              id="leave-notice"
              ariaLabel="Loại"
              value={noNotice ? 'no' : 'yes'}
              onValueChange={(value) => setNoNotice(value === 'no')}
              options={NOTICE_OPTIONS}
            />
            {noNotice && <p className="mt-1 text-xs text-muted-foreground">Tính là 2 ngày nghỉ.</p>}
          </div>
        )}
        <div>
          <Label htmlFor="leave-note">Ghi chú</Label>
          <Input id="leave-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button disabled={pending || !employeeId} onClick={submit}>
          Lưu
        </Button>
      </div>
    </FormDialog>
  )
}
