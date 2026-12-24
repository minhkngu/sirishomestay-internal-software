'use client'
import Link from 'next/link'
import { dayHref } from '../domain/day-href'
import { CardLabels } from '@/components/table-cards'
import { useState, useTransition } from 'react'
import { TimeField } from '@/components/time-field'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { addDays, formatDateVN } from '@/domain/dates'
import { localDateTimeToIso } from '@/domain/hr-schedule'
import type { EmployeeOption } from '@/modules/hr'
import { deleteAttendanceAction, saveAttendanceAction } from '../actions'
import { dayVN, timeVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'

/** Số giờ giữa giờ vào và giờ ra, đã trừ các khoảng nghỉ. */
function overtimeHours(record: AttendanceRecord): number {
  if (!record.actualStart || !record.actualEnd) return 0
  const from = new Date(record.actualStart).getTime(),
    to = new Date(record.actualEnd).getTime()
  const breaks = record.unpaidBreaks.reduce(
    (sum, item) => sum + Math.max(0, Math.min(to, Date.parse(item.end)) - Math.max(from, Date.parse(item.start))),
    0,
  )
  return (to - from - breaks) / 3600000
}
const hoursText = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })

export function OvertimeList({
  month,
  year,
  collapsed,
  records,
  employees,
  canEdit,
  basePath = '/hr/overtime',
}: {
  month: string
  /** Năm đang lọc khi thu gọn hết các tháng. */
  year?: number
  /** Đang thu gọn hết: chỉ hiện bộ lọc năm và các dòng tháng. */
  collapsed?: boolean
  records: AttendanceRecord[]
  employees: EmployeeOption[]
  canEdit: boolean
  /** Đường dẫn trang để chuyển tháng; trang cá nhân của nhân viên dùng đường dẫn riêng. */
  basePath?: string
}) {
  // `null`: đóng; `'new'`: thêm mới; còn lại là bản ghi đang sửa.
  const [editing, setEditing] = useState<AttendanceRecord | 'new' | null>(null)
  const name = (id: string) => employees.find((employee) => employee.id === id)?.fullName ?? ''
  const { filtered, controls, active } = useTableFilter(records, [
    { id: 'employee', label: 'Nhân viên', value: (row) => name(row.employeeId) },
    { id: 'date', label: 'Ngày', type: 'date', value: (row) => row.day },
    { id: 'hours', label: 'Số giờ', type: 'number', value: (row) => overtimeHours(row) },
    { id: 'note', label: 'Ghi chú', value: (row) => row.note },
  ])
  // Chỉ có một nhân viên (trang "của tôi"): không cần lọc theo người.
  const single = employees.length <= 1
  return (
    <div className="space-y-4">
      <PageHeader
        title="Tăng ca"
        action={
          canEdit ? (
            <Button data-add disabled={employees.length === 0} onClick={() => setEditing('new')}>
              Thêm tăng ca
            </Button>
          ) : undefined
        }
      />
      <YearMonthAccordion basePath={basePath} month={collapsed ? null : month} year={year}>
        <SummaryStrip
          items={[
            {
              label: 'Tổng giờ',
              value: hoursText(filtered.reduce((sum, r) => sum + overtimeHours(r), 0)),
              unit: 'giờ',
            },
            { label: 'Số lần tăng ca', value: String(filtered.length), unit: 'lần' },
            ...(single
              ? []
              : [
                  { label: 'Nhân viên', value: String(new Set(filtered.map((r) => r.employeeId)).size), unit: 'người' },
                ]),
          ]}
        />
        {!single && (
          <div data-filters className="flex flex-wrap items-center gap-2">
            {controls}
          </div>
        )}
        {filtered.length === 0 ? (
          <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Không có tăng ca nào trong tháng'} />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <Table data-cards>
              <TableHeader>
                <TableRow>
                  <TableHead>Ngày</TableHead>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead>Thời gian</TableHead>
                  <TableHead className="text-right">Số giờ</TableHead>
                  <TableHead>Ghi chú</TableHead>
                  {canEdit && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {filtered.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell data-m="foot">
                      <Link
                        prefetch={false}
                        href={dayHref(basePath.startsWith('/my-'), record)}
                        className="hover:underline"
                      >
                        {formatDateVN(record.day)}
                      </Link>
                    </TableCell>
                    <TableCell data-m="title" className="font-medium">
                      {name(record.employeeId)}
                    </TableCell>
                    <TableCell data-m="meta">
                      {record.actualStart && record.actualEnd
                        ? `${timeVN(record.actualStart)}–${timeVN(record.actualEnd)}${
                            dayVN(record.actualEnd) > dayVN(record.actualStart) ? ' (hôm sau)' : ''
                          }`
                        : 'Thiếu giờ'}
                    </TableCell>
                    <TableCell data-m="value" className="text-right font-semibold max-lg:after:content-['_giờ']">
                      {hoursText(overtimeHours(record))}
                    </TableCell>
                    <TableCell data-m="line" className="whitespace-normal">
                      {record.note || '—'}
                    </TableCell>
                    {canEdit && (
                      <TableCell data-m="tools">
                        <RowActions>
                          <RowEditButton label="Sửa tăng ca" onClick={() => setEditing(record)} />
                          <DeleteButton
                            label="Xoá tăng ca"
                            title="Xoá lần tăng ca này?"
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
        <OvertimeDialog
          month={month}
          employees={employees}
          record={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function OvertimeDialog({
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
  const [start, setStart] = useState(record?.actualStart ? timeVN(record.actualStart) : '')
  const [end, setEnd] = useState(record?.actualEnd ? timeVN(record.actualEnd) : '')
  const [note, setNote] = useState(record?.note ?? '')
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const submit = () =>
    transition(async () => {
      if (!start || !end) {
        setError('Nhập giờ bắt đầu và giờ kết thúc')
        return
      }
      // Giữ ngày bắt đầu đã ghi; giờ kết thúc không sau giờ bắt đầu thì hiểu là sang ngày hôm sau.
      const startDay = record?.actualStart ? dayVN(record.actualStart) : day
      const endDay = end <= start ? addDays(startDay, 1) : startDay
      const result = await saveAttendanceAction({
        id: record?.id,
        employeeId,
        shiftId: record?.shiftId ?? null,
        day,
        kind: 'overtime',
        actualStart: localDateTimeToIso(`${startDay}T${start}`),
        actualEnd: localDateTimeToIso(`${endDay}T${end}`),
        unpaidBreaks: (record?.unpaidBreaks ?? []).map((item) => ({ start: item.start, end: item.end })),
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
      title={record ? 'Sửa tăng ca' : 'Thêm tăng ca'}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="sm"
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="overtime-employee">Nhân viên</Label>
          <OptionSelect
            id="overtime-employee"
            ariaLabel="Nhân viên"
            disabled={!!record}
            value={employeeId}
            onValueChange={setEmployeeId}
            options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
          />
        </div>
        {record ? (
          <p className="text-sm text-muted-foreground">
            Ngày {formatDateVN(record.day)}. Muốn đổi người hoặc ngày thì xoá rồi thêm lại.
          </p>
        ) : (
          <DateField id="overtime-day" label="Ngày" value={day} onValueChange={setDay} />
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="overtime-start">Từ giờ</Label>
            <TimeField id="overtime-start" ariaLabel="Từ giờ" value={start} onValueChange={setStart} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="overtime-end">Đến giờ</Label>
            <TimeField id="overtime-end" ariaLabel="Đến giờ" value={end} onValueChange={setEnd} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="overtime-note">Ghi chú</Label>
          <Input id="overtime-note" value={note} onChange={(e) => setNote(e.target.value)} />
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
