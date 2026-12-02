'use client'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { EmploymentTerms } from '../index'

type Day = { start: string; end: string; breakMinutes: number; breakStart?: string }
export type TermsValues = {
  effectiveDate: string
  hourlyRate: string
  monthlySalary: string
  overtimeRate: string
  fixedAllowance: string
  allowanceNote: string
  /** Số ngày được nghỉ mỗi tháng (buồng phòng). */
  daysOff: string
  /** Khung giờ làm cố định, áp dụng cho mọi ngày. */
  hours: Day
}

const WORKDAY: Day = { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' }

export const emptyTerms = (): TermsValues => ({
  effectiveDate: '',
  hourlyRate: '',
  monthlySalary: '',
  overtimeRate: '',
  fixedAllowance: '',
  allowanceNote: '',
  daysOff: '',
  hours: WORKDAY,
})

export const toTermsValues = (term: EmploymentTerms): TermsValues => ({
  effectiveDate: term.effectiveDate,
  hourlyRate: term.hourlyRate ?? '',
  monthlySalary: term.monthlySalary ?? '',
  overtimeRate: term.overtimeRate ?? '',
  fixedAllowance: term.fixedAllowance ?? '',
  allowanceNote: term.allowanceNote,
  daysOff: term.monthlyDaysOff?.toString() ?? '',
  // Mức cũ có lịch theo thứ: lấy khung giờ của ngày làm đầu tiên.
  hours: Object.values(term.weeklySchedule ?? {}).find((day) => day !== null) ?? WORKDAY,
})

/** Dữ liệu gửi cho `saveTermsAction`. */
export const termsInput = (employeeId: string, group: string, values: TermsValues) => ({
  employeeId,
  effectiveDate: values.effectiveDate,
  hourlyRate: values.hourlyRate || null,
  monthlySalary: values.monthlySalary || null,
  overtimeRate: values.overtimeRate || null,
  fixedAllowance: values.fixedAllowance || null,
  allowanceNote: values.allowanceNote,
  monthlyDaysOff: group === 'housekeeping' && values.daysOff !== '' ? Number(values.daysOff) : null,
  weeklySchedule:
    group === 'housekeeping'
      ? Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), values.hours]))
      : null,
})

/** Số ngày nghỉ mỗi tháng và khung giờ làm cố định của buồng phòng. */
export function ScheduleFields({ values, onChange }: { values: TermsValues; onChange: (values: TermsValues) => void }) {
  const hours = values.hours
  const set = (patch: Partial<Day>) => onChange({ ...values, hours: { ...hours, ...patch } })
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Ngày nghỉ và giờ làm cố định</h3>
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-5">
        <div>
          <Label htmlFor="terms-days-off">Ngày nghỉ/tháng</Label>
          <Input
            id="terms-days-off"
            type="number"
            min="0"
            max="27"
            value={values.daysOff}
            onChange={(e) => onChange({ ...values, daysOff: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="terms-start">Giờ vào</Label>
          <Input id="terms-start" type="time" value={hours.start} onChange={(e) => set({ start: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="terms-end">Giờ ra</Label>
          <Input id="terms-end" type="time" value={hours.end} onChange={(e) => set({ end: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="terms-break">Nghỉ giữa ca (phút)</Label>
          <Input
            id="terms-break"
            type="number"
            min="0"
            value={hours.breakMinutes}
            onChange={(e) => set({ breakMinutes: Number(e.target.value) })}
          />
        </div>
        {hours.breakMinutes > 0 && (
          <div>
            <Label htmlFor="terms-break-start">Nghỉ từ</Label>
            <Input
              id="terms-break-start"
              type="time"
              value={hours.breakStart ?? ''}
              onChange={(e) => set({ breakStart: e.target.value })}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export function TermsFields({
  group,
  values,
  onChange,
  dateLocked,
  hideSchedule = false,
}: {
  group: string
  values: TermsValues
  onChange: (values: TermsValues) => void
  /** Mức đã có thì không đổi ngày hiệu lực (ngày mới là một mức mới). */
  dateLocked: boolean
  /** Popup rộng tự đặt `ScheduleFields` ở hàng riêng. */
  hideSchedule?: boolean
}) {
  const set = (patch: Partial<TermsValues>) => onChange({ ...values, ...patch })
  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="terms-date">Ngày hiệu lực</Label>
        <Input
          id="terms-date"
          disabled={dateLocked}
          type="date"
          value={values.effectiveDate}
          onChange={(e) => set({ effectiveDate: e.target.value })}
        />
      </div>
      {group === 'customer_service' ? (
        <div>
          <Label htmlFor="terms-hourly">Đơn giá giờ (đồng)</Label>
          <Input
            id="terms-hourly"
            type="number"
            min="0"
            value={values.hourlyRate}
            onChange={(e) => set({ hourlyRate: e.target.value })}
          />
        </div>
      ) : (
        <>
          <div>
            <Label htmlFor="terms-monthly">Lương tháng (đồng)</Label>
            <Input
              id="terms-monthly"
              type="number"
              min="0"
              value={values.monthlySalary}
              onChange={(e) => set({ monthlySalary: e.target.value })}
            />
          </div>
          <div>
            <Label>Đơn giá tăng ca/giờ</Label>
            <Input
              type="number"
              min="0"
              value={values.overtimeRate}
              onChange={(e) => set({ overtimeRate: e.target.value })}
            />
          </div>
          <div>
            <Label>Phụ cấp cố định</Label>
            <Input
              type="number"
              min="0"
              value={values.fixedAllowance}
              onChange={(e) => set({ fixedAllowance: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="terms-allowance-note">Diễn giải phụ cấp</Label>
            <Input
              id="terms-allowance-note"
              maxLength={500}
              placeholder="Ví dụ: xăng xe, ăn trưa"
              value={values.allowanceNote}
              onChange={(e) => set({ allowanceNote: e.target.value })}
            />
          </div>
        </>
      )}
      {group !== 'customer_service' && !hideSchedule && <ScheduleFields values={values} onChange={onChange} />}
    </div>
  )
}
