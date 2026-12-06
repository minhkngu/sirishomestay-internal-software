'use client'
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useState } from 'react'
import { CSS } from '@dnd-kit/utilities'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { formatDateVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftTemplateOption, ShiftView } from '@/modules/hr-schedule'
import { dayVN, timeVN, type Timesheet, type TimesheetCell, type TimesheetRow } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import { AttendanceQuickDialog } from './attendance-quick-dialog'
import { statusText } from './timesheet-cell'

/** Màu bộ phận khớp `DepartmentHeading`; dùng chung cho chú thích và thẻ trong ngày. */
const DEPARTMENTS = [
  {
    group: 'housekeeping',
    name: 'Buồng phòng',
    dot: 'bg-primary',
    text: 'text-primary',
    chip: 'border-l-primary/60 bg-muted/50 hover:bg-muted',
  },
  {
    group: 'customer_service',
    name: 'CSKH',
    dot: 'bg-amber-500',
    text: 'text-amber-800 dark:text-amber-200',
    chip: 'border-l-amber-500 bg-amber-50/60 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/70',
  },
]
/** Màu riêng cho từng nhân viên để nhìn lịch là phân biệt được ngay; chọn theo thứ tự trong bảng. */
const EMPLOYEE_COLORS = [
  { bar: 'border-l-sky-500', tint: 'bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40', dot: 'bg-sky-500' },
  { bar: 'border-l-rose-500', tint: 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40', dot: 'bg-rose-500' },
  { bar: 'border-l-violet-500', tint: 'bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/40', dot: 'bg-violet-500' },
  { bar: 'border-l-amber-500', tint: 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40', dot: 'bg-amber-500' },
  {
    bar: 'border-l-emerald-500',
    tint: 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40',
    dot: 'bg-emerald-500',
  },
  { bar: 'border-l-pink-500', tint: 'bg-pink-50 hover:bg-pink-100 dark:bg-pink-950/40', dot: 'bg-pink-500' },
  { bar: 'border-l-teal-500', tint: 'bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40', dot: 'bg-teal-500' },
  { bar: 'border-l-orange-500', tint: 'bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/40', dot: 'bg-orange-500' },
]
const CHIP =
  'mb-1 block w-full rounded border-l-2 px-1.5 py-1 text-left text-xs leading-4 outline-none transition-colors last:mb-0 focus-visible:ring-3 focus-visible:ring-ring/40'

function CalendarDay({
  day,
  children,
  canEdit,
  onAdd,
}: {
  day: string
  children: React.ReactNode
  canEdit: boolean
  onAdd: (day: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}`, data: { day }, disabled: !canEdit })
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'min-h-24 border-t border-r border-border/60 bg-card p-2',
        isOver && 'bg-primary/10 ring-2 ring-inset ring-primary',
      )}
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-semibold">{Number(day.slice(8))}</span>
        {canEdit && (
          <button
            type="button"
            aria-label={`Thêm ca ngày ${formatDateVN(day)}`}
            onClick={() => onAdd(day)}
            className="-m-1 flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Plus className="size-4" />
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

function CalendarShift({
  shift,
  day,
  canEdit,
  pending,
  actualText,
  cell,
  className,
  dot,
  onClick,
}: {
  shift: ShiftView
  day: string
  canEdit: boolean
  pending: boolean
  actualText: string
  cell: TimesheetCell
  className: string
  dot: string
  onClick: () => void
}) {
  const draggable = canEdit && !pending
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: shift.id,
    data: { shift },
    disabled: !draggable,
  })
  const time = `${timeVN(shift.startsAt)}–${timeVN(shift.endsAt)}`
  // Cả thẻ vừa bấm để sửa vừa kéo để đổi ngày.
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...(draggable ? { ...attributes, ...listeners } : {})}
      aria-label={[
        `Ca ${shift.employeeName} ngày ${formatDateVN(day)}`,
        time,
        actualText && `công ${actualText}`,
        cell.late && 'đi trễ',
        cell.early && 'về sớm',
        cell.status === 'missing' && 'chưa chấm',
      ]
        .filter(Boolean)
        .join(', ')}
      onClick={onClick}
      style={{ transform: CSS.Translate.toString(transform), zIndex: isDragging ? 20 : undefined }}
      className={cn(
        CHIP,
        'relative cursor-pointer select-none',
        className,
        isDragging && 'cursor-grabbing bg-card ring-2 ring-primary',
      )}
    >
      <span className="block font-semibold tabular-nums">{time}</span>
      <span className="flex items-center gap-1 font-medium break-words">
        <span className={cn('size-2 shrink-0 rounded-full', dot)} />
        {shift.employeeName}
      </span>
      {actualText && (
        <span className="block text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
          Công {actualText}
        </span>
      )}
      {(cell.late || cell.early || cell.status === 'missing') && (
        <span className="mt-1 flex flex-wrap gap-1">
          {cell.late && <Badge variant="destructive">Đi trễ</Badge>}
          {cell.early && <Badge variant="destructive">Về sớm</Badge>}
          {cell.status === 'missing' && <Badge variant="outline">Chưa chấm</Badge>}
        </span>
      )}
    </button>
  )
}

export function ShiftCalendar({
  sheet,
  shifts,
  employees,
  canEdit,
  pending,
  onSelect,
  onAdd,
  onMove,
  visible,
  actual,
  records,
  canEditAttendance,
  shiftTemplates,
}: {
  sheet: Timesheet
  shifts: ShiftView[]
  employees: EmployeeOption[]
  canEdit: boolean
  pending: boolean
  onSelect: (employeeId: string, day: string) => void
  onAdd: (day: string) => void
  onMove: (shift: ShiftView, day: string, employeeId: string) => void
  visible: (row: TimesheetRow, cell: TimesheetCell) => boolean
  actual: (employeeId: string, day: string) => string
  records: AttendanceRecord[] | null
  canEditAttendance: boolean
  shiftTemplates: ShiftTemplateOption[]
}) {
  const [editing, setEditing] = useState<{ shift: ShiftView; day: string } | null>(null)
  const colorOf = (employeeId: string) =>
    EMPLOYEE_COLORS[
      Math.max(
        0,
        sheet.rows.findIndex((row) => row.employeeId === employeeId),
      ) % EMPLOYEE_COLORS.length
    ]
  const inline = canEditAttendance && records !== null
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Cảm ứng: nhấn giữ mới kéo, vuốt vẫn cuộn được lịch.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    // Enter dành cho mở ca, Space để nhấc và thả.
    useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  )
  const onDragEnd = (event: DragEndEvent) => {
    const shift = event.active.data.current?.shift as ShiftView | undefined
    const day = event.over?.data.current?.day as string | undefined
    if (shift && day && day !== dayVN(shift.startsAt)) onMove(shift, day, shift.employeeId)
  }
  return (
    <>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Chú thích nhân viên">
        {DEPARTMENTS.flatMap((item) =>
          sheet.rows
            .filter((row) => row.group === item.group)
            .map((row) => (
              <li key={row.employeeId} className="flex items-center gap-1.5">
                <span className={cn('size-2.5 rounded-full', colorOf(row.employeeId).dot)} />
                <span className="text-foreground">{row.fullName}</span>
                <span>{item.name}</span>
              </li>
            )),
        )}
      </ul>
      <DndContext
        id="hr-shift-calendar"
        sensors={sensors}
        autoScroll={{ acceleration: 2, threshold: { x: 0.05, y: 0.05 } }}
        onDragEnd={onDragEnd}
      >
        {/* relative: giữ các nhãn sr-only trong vùng cuộn, không làm trang rộng ra trên điện thoại. */}
        <div className="relative overflow-x-auto rounded-xl border">
          <div className="grid min-w-[700px] grid-cols-7">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => (
              <div
                key={day}
                className="border-b border-border/60 bg-card p-2 text-center text-xs font-medium text-muted-foreground"
              >
                {day}
              </div>
            ))}
            {Array.from({ length: (new Date(`${sheet.days[0]}T00:00:00Z`).getUTCDay() + 6) % 7 }, (_, i) => (
              <div key={`empty-${i}`} className="min-h-24 border-t border-r bg-muted/30" />
            ))}
            {sheet.days.map((day, i) => (
              <CalendarDay key={day} day={day} canEdit={canEdit && !pending} onAdd={onAdd}>
                {DEPARTMENTS.map((department) => {
                  const rows = sheet.rows.filter((row) => row.group === department.group && visible(row, row.cells[i]))
                  if (!rows.length) return null
                  return (
                    <section key={department.group} className="mt-1.5 first-of-type:mt-0">
                      {/* Ngày nào cũng ghi tên bộ phận để các ô thẳng hàng như nhau. */}
                      <h3 className={cn('mb-0.5 text-[11px] font-semibold', department.text)}>{department.name}</h3>
                      {rows.map((row) => {
                        const cell = row.cells[i]
                        const dayShifts = cell.shifts
                          .map((item) => shifts.find((s) => s.id === item.id))
                          .filter((item): item is ShiftView => !!item)
                        if (dayShifts.length)
                          return dayShifts.map((shift) => (
                            <CalendarShift
                              key={shift.id}
                              shift={shift}
                              day={day}
                              canEdit={canEdit}
                              pending={pending}
                              actualText={actual(row.employeeId, day)}
                              cell={cell}
                              className={cn(colorOf(row.employeeId).bar, colorOf(row.employeeId).tint)}
                              dot={colorOf(row.employeeId).dot}
                              // Ngày nhiều ca không lưu theo ngày được nên vẫn mở bảng chi tiết.
                              onClick={() =>
                                inline && dayShifts.length === 1
                                  ? setEditing({ shift, day })
                                  : onSelect(shift.employeeId, day)
                              }
                            />
                          ))
                        return (
                          <button
                            key={row.employeeId}
                            type="button"
                            onClick={() => onSelect(row.employeeId, day)}
                            className={cn(
                              CHIP,
                              cell.status === 'leave'
                                ? 'border-l-destructive bg-destructive/10 text-destructive hover:bg-destructive/20'
                                : cn(colorOf(row.employeeId).bar, colorOf(row.employeeId).tint),
                            )}
                          >
                            <span className="flex items-center gap-1 font-medium break-words" title={row.fullName}>
                              <span className={cn('size-2 shrink-0 rounded-full', colorOf(row.employeeId).dot)} />
                              {row.fullName}
                            </span>
                            <span
                              className={
                                cell.status === 'default'
                                  ? 'sr-only'
                                  : 'mt-0.5 inline-block rounded bg-card px-1 text-[11px] font-medium first-letter:uppercase'
                              }
                            >
                              {statusText(cell)}
                            </span>
                            {actual(row.employeeId, day) && (
                              <span className="block text-muted-foreground">Công {actual(row.employeeId, day)}</span>
                            )}
                          </button>
                        )
                      })}
                    </section>
                  )
                })}
              </CalendarDay>
            ))}
          </div>
        </div>
      </DndContext>
      {editing && (
        <AttendanceQuickDialog
          key={editing.shift.id}
          shift={editing.shift}
          attendance={records?.find((r) => r.shiftId === editing.shift.id && r.kind === 'shift')}
          canEditShift={canEdit}
          employees={employees}
          pending={pending}
          onMove={(employeeId) => onMove(editing.shift, editing.day, employeeId)}
          shiftTemplates={shiftTemplates}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
