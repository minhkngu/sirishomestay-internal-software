'use client'

import { MonthSwitcher } from '@/components/list/month-switcher'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDotsIcon as CalendarDays, PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { addDays, daysInMonth, formatDateVN, todayVN, VN_TIME_ZONE } from '@/domain/dates'
import { dayBounds, overlaps } from '@/domain/hr-schedule'
import { cn } from '@/lib/utils'
import type { MyShiftView, ShiftView } from '../index'
import { ShiftDialog } from './shift-dialog'

type DisplayShift = MyShiftView & Partial<Pick<ShiftView, 'employeeId' | 'employeeName'>>
const weekdays = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật']
const shortWeekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const clock = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
const dayOf = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
/** Giờ vào–ra và, nếu ca qua ngày, ngày kết thúc để ghi ở dòng riêng. */
function shiftTimeParts(shift: DisplayShift): { range: string; endsOn: string | null } {
  const starts = new Date(shift.startsAt),
    ends = new Date(shift.endsAt)
  const endDay = dayOf.format(ends),
    startDay = dayOf.format(starts)
  return {
    range: `${clock.format(starts)} – ${clock.format(ends)}`,
    endsOn: endDay !== startDay ? formatDateVN(endDay) : null,
  }
}
function shiftTime(shift: DisplayShift): string {
  const { range, endsOn } = shiftTimeParts(shift)
  return `${range}${endsOn ? ` (${endsOn})` : ''}`
}

/** Buồng phòng không chia nghỉ có lương hay không, chỉ ghi khi không báo trước. */
function leaveText(leave: { kind?: string; noNotice?: boolean }, housekeeping?: boolean): string {
  if (leave.noNotice) return 'Nghỉ không báo trước'
  if (housekeeping) return 'Nghỉ'
  return leave.kind === 'paid_leave' ? 'Nghỉ có lương' : leave.kind === 'unpaid_leave' ? 'Nghỉ không lương' : 'Nghỉ'
}

export function MonthCalendar({
  month,
  shifts,
  employees = [],
  canEdit = false,
  personal = false,
  initialDay,
  leaves = [],
  actuals = [],
  housekeeping = false,
  employment,
}: {
  month: string
  shifts: DisplayShift[]
  employees?: { id: string; fullName: string }[]
  canEdit?: boolean
  personal?: boolean
  /** Ngày chọn sẵn khi mở từ một bản ghi nghỉ, tăng ca. */
  initialDay?: string
  housekeeping?: boolean
  employment?: { startDate: string; endDate: string | null }
  leaves?: { id: string; day: string; kind?: string; noNotice?: boolean; name?: string }[]
  /** Giờ vào–ra thực tế đã chấm công, hiện ngay trong ô ngày (lịch cá nhân). */
  actuals?: { id: string; day: string; actualStart: string | null; actualEnd: string | null }[]
}) {
  const today = todayVN()
  const [selected, setSelected] = useState(initialDay ?? (month === today.slice(0, 7) ? today : `${month}-01`))
  const [dialog, setDialog] = useState<{ day: string; shift?: ShiftView } | null>(null)
  const router = useRouter()
  useEffect(() => {
    if (!personal) return
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [personal, router])
  const activeDay = selected.startsWith(month) ? selected : month === today.slice(0, 7) ? today : `${month}-01`
  const first = `${month}-01`,
    count = daysInMonth(month)
  const leading = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7
  const cells = Array.from({ length: Math.ceil((leading + count) / 7) * 7 }, (_, i) =>
    i < leading || i >= leading + count ? null : addDays(first, i - leading),
  )
  const shiftsOn = (day: string) => {
    const [start, end] = dayBounds(day)
    return shifts.filter((shift) => overlaps(new Date(shift.startsAt), new Date(shift.endsAt), start, end))
  }
  const selectedShifts = shiftsOn(activeDay)
  const selectedLeaves = leaves.filter((leave) => leave.day === activeDay)
  const selectedActuals = actuals.filter((item) => item.day === activeDay)
  const outsideEmployment =
    employment && (activeDay < employment.startDate || (!!employment.endDate && activeDay > employment.endDate))
  const path = personal ? '/my-schedule' : '/hr/schedule'
  const edit = (day: string, shift: DisplayShift) => {
    if (canEdit && shift.employeeId && shift.employeeName) setDialog({ day, shift: shift as ShiftView })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <MonthSwitcher month={month} basePath={path} />
        <span className="ml-auto text-sm text-muted-foreground">
          {housekeeping
            ? `${leaves.length} ngày nghỉ trong tháng`
            : `${shifts.length} ca · ${actuals.length} ngày đã chấm công`}
        </span>
      </div>
      {!personal && employees.length === 0 && (
        <p className="rounded-xl border border-border/70 bg-card px-4 py-3 text-sm text-muted-foreground">
          Chưa có nhân viên CSKH để phân ca.{' '}
          <Link prefetch={false} href="/hr" className="font-medium text-primary underline">
            Thêm hồ sơ nhân viên
          </Link>
          .
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div className="grid grid-cols-7 border-b border-border/70 bg-muted/30">
          {weekdays.map((name, i) => (
            <div key={name} className="px-1 py-3 text-center text-xs font-medium text-muted-foreground">
              <span className="hidden sm:inline">{name}</span>
              <span className="sm:hidden">{shortWeekdays[i]}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, index) => {
            if (!day)
              return (
                <div
                  key={`blank-${index}`}
                  className="min-h-14 border-b border-r border-border/50 bg-muted/20 md:min-h-28"
                />
              )
            const dayShifts = shiftsOn(day),
              dayLeaves = leaves.filter((leave) => leave.day === day),
              dayActuals = actuals.filter((item) => item.day === day),
              selectedDay = day === activeDay
            return (
              <div
                key={day}
                className={cn(
                  'min-w-0 min-h-14 border-b border-r border-border/50 p-1 md:min-h-28 md:p-2',
                  selectedDay && 'bg-primary/5',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label={`Xem ngày ${formatDateVN(day)}`}
                    aria-pressed={selectedDay}
                    onClick={() => setSelected(day)}
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium',
                      day === today && !selectedDay && 'text-primary ring-1 ring-primary/50',
                      selectedDay && 'bg-primary text-primary-foreground',
                    )}
                  >
                    {Number(day.slice(-2))}
                  </button>
                  {canEdit && employees.length > 0 && (
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      className="hidden md:inline-flex"
                      aria-label={`Thêm ca ngày ${formatDateVN(day)}`}
                      onClick={() => setDialog({ day })}
                    >
                      <Plus />
                    </Button>
                  )}
                </div>
                {(dayShifts.length > 0 || dayLeaves.length > 0 || dayActuals.length > 0) && (
                  <span className="mx-auto mt-1 block size-1.5 rounded-full bg-primary md:hidden" />
                )}
                <div className="mt-1 hidden space-y-1 md:block">
                  {dayLeaves.map((leave) => (
                    <div key={leave.id} className="truncate rounded-md bg-amber-100 px-1.5 py-1 text-xs text-amber-900">
                      {leave.name ? `${leave.name}: ` : ''}
                      {leaveText(leave, housekeeping)}
                    </div>
                  ))}
                  {dayShifts.slice(0, 3).map((shift) =>
                    canEdit ? (
                      <button
                        key={shift.id}
                        type="button"
                        onClick={() => edit(day, shift)}
                        className="block w-full truncate rounded-md bg-primary/10 px-1.5 py-1 text-left text-xs text-foreground hover:bg-primary/20"
                      >
                        <span className="block truncate font-medium">{shift.employeeName}</span>
                        <span className="block truncate text-muted-foreground">{shiftTime(shift)}</span>
                      </button>
                    ) : (
                      <div key={shift.id} className="rounded-md bg-primary/10 px-1.5 py-1 text-xs">
                        {shift.employeeName && <span className="block truncate font-medium">{shift.employeeName}</span>}
                        <span className="block whitespace-nowrap">{shiftTimeParts(shift).range}</span>
                        {shiftTimeParts(shift).endsOn && (
                          <span className="block text-muted-foreground">đến {shiftTimeParts(shift).endsOn}</span>
                        )}
                      </div>
                    ),
                  )}
                  {dayActuals.map((item) => (
                    <div key={item.id} className="rounded-md bg-emerald-100 px-1.5 py-1 text-xs text-emerald-900">
                      <span className="block text-xs text-emerald-800/80">Chấm công</span>
                      <span className="block whitespace-nowrap">
                        {item.actualStart ? clock.format(new Date(item.actualStart)) : '--:--'} –{' '}
                        {item.actualEnd ? clock.format(new Date(item.actualEnd)) : '--:--'}
                      </span>
                    </div>
                  ))}
                  {dayShifts.length > 3 && (
                    <button
                      type="button"
                      className="px-1 text-xs text-muted-foreground underline"
                      onClick={() => setSelected(day)}
                    >
                      +{dayShifts.length - 3} ca khác
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {/* Lịch cá nhân trên máy tính đã hiện đủ trong ô ngày; điện thoại chỉ có chấm nhỏ nên cần khung này. */}
      <section className={cn('rounded-2xl border border-border/70 bg-card p-4', personal && 'md:hidden')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Ngày {formatDateVN(activeDay)}</h2>
            <p className="text-sm text-muted-foreground">
              {housekeeping && outsideEmployment
                ? 'Ngoài thời gian làm việc'
                : housekeeping && selectedLeaves.length === 0
                  ? 'Mặc định đi làm'
                  : `${selectedShifts.length} ca · ${selectedLeaves.length} ngày nghỉ`}
            </p>
          </div>
          {canEdit && employees.length > 0 && (
            <Button variant="outline" onClick={() => setDialog({ day: activeDay })}>
              <Plus /> Thêm ca
            </Button>
          )}
        </div>
        {selectedLeaves.map((leave) => (
          <p key={leave.id} className="pt-3 text-sm">
            {leave.name ? `${leave.name}: ` : ''}
            {leaveText(leave, housekeeping)}
          </p>
        ))}
        {selectedActuals.map((item) => (
          <p key={item.id} className="pt-3 text-sm">
            <span className="font-medium">Chấm công: </span>
            {item.actualStart ? clock.format(new Date(item.actualStart)) : '--:--'} –{' '}
            {item.actualEnd ? clock.format(new Date(item.actualEnd)) : '--:--'}
          </p>
        ))}
        {selectedShifts.length === 0 && selectedLeaves.length === 0 && selectedActuals.length === 0 && !housekeeping ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <CalendarDays className="size-4" /> Chưa có ca nào trong ngày này.
          </div>
        ) : selectedShifts.length > 0 ? (
          <div className="mt-3 divide-y divide-border/70">
            {selectedShifts.map((shift) => (
              <div key={shift.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{shift.employeeName || 'Ca làm việc'}</p>
                  <p className="text-muted-foreground">
                    {shiftTime(shift)}
                    {shift.note && ` · ${shift.note}`}
                  </p>
                </div>
                {canEdit && (
                  <Button variant="ghost" size="sm" onClick={() => edit(activeDay, shift)}>
                    Sửa
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : null}
      </section>
      {dialog && (
        <ShiftDialog day={dialog.day} shift={dialog.shift} employees={employees} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}
