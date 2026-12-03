'use client'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus } from 'lucide-react'
import { formatDateVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftView } from '@/modules/hr-schedule'
import { dayVN, timeVN, type Timesheet, type TimesheetCell, type TimesheetRow } from '../domain/timesheet'
import { STATUS_NAMES } from './timesheet-cell'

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
      className={cn('min-h-28 border-t border-r p-1.5', isOver && 'bg-primary/10 ring-2 ring-inset ring-primary')}
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-semibold">{Number(day.slice(8))}</span>
        {canEdit && (
          <button
            type="button"
            aria-label={`Thêm ca ngày ${formatDateVN(day)}`}
            onClick={() => onAdd(day)}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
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
  employees,
  canEdit,
  pending,
  actualText,
  lateOrEarly,
  onSelect,
  onMove,
}: {
  shift: ShiftView
  day: string
  employees: EmployeeOption[]
  canEdit: boolean
  pending: boolean
  actualText: string
  lateOrEarly: boolean
  onSelect: (employeeId: string, day: string) => void
  onMove: (shift: ShiftView, day: string, employeeId: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: shift.id,
    data: { shift },
    disabled: !canEdit || pending,
  })
  const options = employees.filter(
    (employee) =>
      employee.group === 'customer_service' &&
      employee.startDate <= day &&
      (!employee.endDate || employee.endDate >= day),
  )
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        zIndex: isDragging ? 20 : undefined,
        position: 'relative',
      }}
      className={cn('mb-1 rounded bg-muted px-1.5 py-1 text-xs', isDragging && 'opacity-70 shadow-lg')}
    >
      <div className="flex items-center gap-1">
        {canEdit && (
          <button
            type="button"
            {...listeners}
            {...attributes}
            aria-label={`Kéo ca ${shift.employeeName} ngày ${formatDateVN(day)}`}
            className="touch-none cursor-grab rounded p-0.5 hover:bg-accent disabled:opacity-50"
            disabled={pending}
          >
            <GripVertical className="size-4" />
          </button>
        )}
        <button
          type="button"
          className="min-w-0 flex-1 text-left hover:underline"
          onClick={() => onSelect(shift.employeeId, day)}
        >
          {timeVN(shift.startsAt)}–{timeVN(shift.endsAt)}
        </button>
      </div>
      {actualText && (
        <span className="block">
          Công: {actualText}
          {lateOrEarly && ' · Trễ/sớm'}
        </span>
      )}
      {canEdit ? (
        <select
          aria-label={`Nhân viên ca ${formatDateVN(day)} ${shift.employeeName}`}
          className="mt-1 w-full rounded border border-border bg-card px-1 py-0.5 text-xs"
          value={shift.employeeId}
          disabled={pending}
          onChange={(event) => {
            if (event.target.value !== shift.employeeId) onMove(shift, day, event.target.value)
          }}
        >
          {!options.some((e) => e.id === shift.employeeId) && (
            <option value={shift.employeeId}>{shift.employeeName}</option>
          )}
          {options.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.fullName}
            </option>
          ))}
        </select>
      ) : (
        <span className="block font-medium">{shift.employeeName}</span>
      )}
    </div>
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
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  )
  const onDragEnd = (event: DragEndEvent) => {
    const shift = event.active.data.current?.shift as ShiftView | undefined
    const day = event.over?.data.current?.day as string | undefined
    if (shift && day && day !== dayVN(shift.startsAt)) onMove(shift, day, shift.employeeId)
  }
  return (
    <DndContext
      id="hr-shift-calendar"
      sensors={sensors}
      autoScroll={{ acceleration: 2, threshold: { x: 0.05, y: 0.05 } }}
      onDragEnd={onDragEnd}
    >
      <div className="overflow-x-auto rounded-xl border">
        <div className="grid min-w-[700px] grid-cols-7">
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => (
            <div key={day} className="bg-muted p-2 text-center text-xs font-medium">
              {day}
            </div>
          ))}
          {Array.from({ length: (new Date(`${sheet.days[0]}T00:00:00Z`).getUTCDay() + 6) % 7 }, (_, i) => (
            <div key={`empty-${i}`} className="min-h-24 border-t border-r bg-muted/30" />
          ))}
          {sheet.days.map((day, i) => (
            <CalendarDay key={day} day={day} canEdit={canEdit && !pending} onAdd={onAdd}>
              {sheet.rows
                .filter((row) => visible(row, row.cells[i]))
                .map((row) => {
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
                        employees={employees}
                        canEdit={canEdit}
                        pending={pending}
                        actualText={actual(row.employeeId, day)}
                        lateOrEarly={cell.lateOrEarly}
                        onSelect={onSelect}
                        onMove={onMove}
                      />
                    ))
                  return (
                    <button
                      key={row.employeeId}
                      type="button"
                      onClick={() => onSelect(row.employeeId, day)}
                      className="mb-1 block w-full rounded bg-muted px-1.5 py-1 text-left text-xs hover:bg-accent"
                    >
                      <span className="font-medium">{row.fullName}</span> {STATUS_NAMES[cell.status]}
                      {actual(row.employeeId, day) && (
                        <span className="block">Công: {actual(row.employeeId, day)}</span>
                      )}
                      {cell.lateOrEarly && ' •'}
                    </button>
                  )
                })}
            </CalendarDay>
          ))}
        </div>
      </div>
    </DndContext>
  )
}
