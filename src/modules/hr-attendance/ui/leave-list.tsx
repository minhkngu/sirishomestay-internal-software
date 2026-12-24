'use client'
import Link from 'next/link'
import { dayHref } from '../domain/day-href'
import { CardLabels } from '@/components/table-cards'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { DateField } from '@/components/date-field'
import { DeleteButton } from '@/components/delete-button'
import { FormDialog } from '@/components/form-dialog'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { YearMonthAccordion } from '@/components/list/year-month-accordion'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { OptionSelect } from '@/components/option-select'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateVN } from '@/domain/dates'
import { EMPLOYEE_GROUPS, NOTICE_OPTIONS, attendanceLabel } from '@/domain/hr-labels'
import { leaveConsequence } from '../domain/leave-consequence'
import { AttendanceForm } from './attendance-form'
import type { ShiftView } from '@/modules/hr-schedule'
import { attendanceMonthShiftsAction } from '@/modules/hr-schedule/actions'
import type { EmployeeOption } from '@/modules/hr'
import { deleteAttendanceAction } from '../actions'
import type { AttendanceRecord } from '../index'

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy']
const weekdayOf = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]

/** Theo dõi ngày nghỉ của buồng phòng theo tháng; tiền cộng, trừ xem ở Bảng lương. */
export function LeaveList({
  month,
  year,
  collapsed,
  records,
  employees,
  shifts,
  penalties,
  canViewPayroll,
  canEdit,
  basePath = '/hr/leaves',
}: {
  month: string
  /** Năm đang lọc khi thu gọn hết các tháng. */
  year?: number
  /** Đang thu gọn hết: chỉ hiện bộ lọc năm và các dòng tháng. */
  collapsed?: boolean
  records: AttendanceRecord[]
  employees: EmployeeOption[]
  shifts: ShiftView[]
  penalties: Record<string, number>
  canViewPayroll: boolean
  canEdit: boolean
  /** Đường dẫn trang để chuyển tháng; trang cá nhân của nhân viên dùng đường dẫn riêng. */
  basePath?: string
}) {
  // `null`: đóng; `'new'`: thêm mới; còn lại là bản ghi đang sửa.
  const [editing, setEditing] = useState<AttendanceRecord | 'new' | null>(null)
  const [group, setGroup] = useState('all')
  const name = (id: string) => employees.find((employee) => employee.id === id)?.fullName ?? ''
  const grouped = records.filter(
    (record) => group === 'all' || employees.find((employee) => employee.id === record.employeeId)?.group === group,
  )
  const { filtered, controls, active } = useTableFilter(grouped, [
    { id: 'employee', label: 'Nhân viên', value: (row) => name(row.employeeId) },
    { id: 'date', label: 'Ngày nghỉ', type: 'date', value: (row) => row.day },
    { id: 'note', label: 'Ghi chú', value: (row) => row.note },
    { id: 'notice', label: 'Báo trước', value: (row) => NOTICE_OPTIONS[row.noNotice ? 1 : 0].label },
  ])
  // Chỉ có một nhân viên (trang "của tôi"): không cần lọc theo người.
  const single = employees.length <= 1
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ngày nghỉ"
        action={
          canEdit ? (
            <Button data-add disabled={employees.length === 0} onClick={() => setEditing('new')}>
              Thêm ngày nghỉ
            </Button>
          ) : undefined
        }
      />
      <YearMonthAccordion basePath={basePath} month={collapsed ? null : month} year={year}>
        <SummaryStrip
          items={[
            { label: 'Ngày nghỉ', value: String(filtered.length), unit: 'ngày' },
            { label: 'Không báo trước', value: String(filtered.filter((row) => row.noNotice).length), unit: 'ngày' },
            ...(single
              ? []
              : [
                  {
                    label: 'Nhân viên',
                    value: String(new Set(filtered.map((row) => row.employeeId)).size),
                    unit: 'người',
                  },
                ]),
          ]}
        />
        {!single && (
          <div data-filters className="flex flex-wrap items-center gap-2">
            <div className="w-56">
              <OptionSelect
                ariaLabel="Nhóm nhân viên"
                value={group}
                onValueChange={setGroup}
                options={[
                  { value: 'all', label: 'Tất cả nhân viên' },
                  ...EMPLOYEE_GROUPS.map((item) => ({ value: item.value, label: item.label })),
                ]}
              />
            </div>
            {controls}
          </div>
        )}
        {filtered.length === 0 ? (
          <EmptyState
            title={active || group !== 'all' ? 'Không có kết quả phù hợp bộ lọc' : 'Không có ngày nghỉ nào trong tháng'}
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <Table data-cards>
              <TableHeader>
                <TableRow>
                  <TableHead>Ngày</TableHead>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead>Ảnh hưởng lương</TableHead>
                  <TableHead>Ghi chú</TableHead>
                  {canEdit && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {filtered.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell data-m="aside">
                      <Link
                        prefetch={false}
                        href={dayHref(basePath.startsWith('/my-'), record)}
                        className="hover:underline"
                      >
                        {formatDateVN(record.day)}
                      </Link>
                      <span className="block text-xs text-muted-foreground">{weekdayOf(record.day)}</span>
                    </TableCell>
                    <TableCell data-m="title" className="font-medium">
                      {name(record.employeeId)}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {EMPLOYEE_GROUPS.find(
                          (item) =>
                            item.value === employees.find((employee) => employee.id === record.employeeId)?.group,
                        )?.label ?? '—'}
                      </span>
                    </TableCell>
                    <TableCell data-m="line">
                      {attendanceLabel(
                        { kind: record.kind },
                        employees.find((employee) => employee.id === record.employeeId)?.group ?? '',
                      )}{' '}
                      <span className="block text-xs text-muted-foreground">
                        {NOTICE_OPTIONS[record.noNotice ? 1 : 0].label}
                      </span>
                    </TableCell>
                    <TableCell data-m="foot">
                      {leaveConsequence(
                        employees.find((employee) => employee.id === record.employeeId)?.group ?? '',
                        record.noNotice,
                        penalties[record.id] ?? null,
                        canViewPayroll,
                        record.kind,
                      )}
                    </TableCell>
                    <TableCell data-m="meta" className="whitespace-normal">
                      {record.note || '—'}
                    </TableCell>
                    {canEdit && (
                      <TableCell data-m="tools">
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
            <CardLabels />
          </div>
        )}
      </YearMonthAccordion>
      {editing && (
        <LeaveDialog
          month={month}
          employees={employees}
          shifts={shifts}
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
  shifts,
  record,
  onClose,
}: {
  month: string
  employees: EmployeeOption[]
  shifts: ShiftView[]
  record?: AttendanceRecord
  onClose: () => void
}) {
  const [employeeId, setEmployeeId] = useState(record?.employeeId ?? '')
  const [department, setDepartment] = useState('')
  const departmentEmployees = employees.filter((item) => item.group === department)
  const [day, setDay] = useState(record?.day ?? `${month}-01`)
  const router = useRouter()
  // Ngày ngoài tháng đang xem vẫn ghi được: nạp thêm ca của tháng đó, lưu xong chuyển sang tháng đó.
  const dayMonth = day.slice(0, 7)
  const otherMonth = !!day && dayMonth !== month
  const [loaded, setLoaded] = useState<{ month: string; shifts: ShiftView[]; error?: string } | null>(null)
  useEffect(() => {
    if (!otherMonth) return
    let current = true
    attendanceMonthShiftsAction(dayMonth).then((result) => {
      if (!current) return
      setLoaded(
        result.ok ? { month: dayMonth, shifts: result.data } : { month: dayMonth, shifts: [], error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [dayMonth, otherMonth])
  const other = otherMonth && loaded?.month === dayMonth ? loaded : null
  const dayShifts = otherMonth ? (other && !other.error ? other.shifts : null) : shifts
  const employee = employees.find((item) => item.id === employeeId)
  const formEmployee: EmployeeOption = employee ?? {
    id: '',
    fullName: '',
    group: department,
    startDate: '',
    endDate: null,
  }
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
            {employee?.fullName}, ngày {formatDateVN(day)}. Muốn đổi người hoặc ngày thì xoá rồi thêm lại.
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="leave-department">Bộ phận</Label>
              <OptionSelect
                id="leave-department"
                ariaLabel="Bộ phận"
                value={department}
                onValueChange={(value) => {
                  setDepartment(value)
                  setEmployeeId('')
                }}
                options={EMPLOYEE_GROUPS.map((item) => ({ value: item.value, label: item.label }))}
                placeholder="Chọn bộ phận"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="leave-employee">Nhân viên</Label>
              <OptionSelect
                id="leave-employee"
                ariaLabel="Nhân viên"
                value={employeeId}
                onValueChange={setEmployeeId}
                options={departmentEmployees.map((item) => ({ value: item.id, label: item.fullName }))}
                disabled={!department}
                placeholder={department ? 'Chọn nhân viên' : 'Chọn bộ phận trước'}
              />
            </div>
            <DateField id="leave-day" label="Ngày nghỉ" value={day} onValueChange={setDay} />
          </>
        )}
        {otherMonth && (
          <p className="text-xs text-muted-foreground">
            Ngày thuộc tháng {dayMonth.slice(5)}/{dayMonth.slice(0, 4)}; lưu xong sẽ chuyển sang tháng đó.
          </p>
        )}
        {other?.error && <p className="text-sm text-destructive">{other.error}</p>}
        <AttendanceForm
          key={record?.id ?? 'new'}
          employee={formEmployee}
          day={day}
          shifts={dayShifts ?? []}
          record={record}
          preset={{ kind: 'unpaid_leave' }}
          leaveOnly
          saveDisabled={!day || !dayShifts}
          onDone={() => {
            onClose()
            if (otherMonth) router.push(`/hr/leaves?month=${dayMonth}`)
          }}
        />
      </div>
    </FormDialog>
  )
}
