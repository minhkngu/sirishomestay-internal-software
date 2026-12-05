'use client'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { EmploymentTerms } from '../index'

type Day = { start: string; end: string; breakMinutes: number; breakStart?: string }
export type TermsValues = {
  effectiveDate: string
  hourlyRate: string
  shiftHourlyRates: Record<string, string>
  monthlySalary: string
  overtimeRate: string
  fixedAllowance: string
  socialInsurance: string
  insuranceSalary: string
  fixedAllowances: { name: string; amount: string }[]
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
  shiftHourlyRates: {},
  monthlySalary: '',
  overtimeRate: '',
  fixedAllowance: '',
  socialInsurance: '',
  insuranceSalary: '',
  fixedAllowances: [],
  allowanceNote: '',
  daysOff: '',
  hours: WORKDAY,
})

export const toTermsValues = (term: EmploymentTerms): TermsValues => ({
  effectiveDate: term.effectiveDate,
  hourlyRate: term.hourlyRate ?? '',
  shiftHourlyRates: term.shiftHourlyRates ?? {},
  monthlySalary: term.monthlySalary ?? '',
  overtimeRate: term.overtimeRate ?? '',
  fixedAllowance: term.fixedAllowance ?? '',
  socialInsurance: term.socialInsurance ?? '',
  insuranceSalary: term.insuranceSalary ?? '',
  fixedAllowances: term.fixedAllowances?.length
    ? term.fixedAllowances
    : term.fixedAllowance
      ? [{ name: term.allowanceNote || 'Phụ cấp cố định', amount: term.fixedAllowance }]
      : [],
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
  shiftHourlyRates: Object.fromEntries(Object.entries(values.shiftHourlyRates).filter(([, value]) => value !== '')),
  monthlySalary: values.monthlySalary || null,
  overtimeRate: values.overtimeRate || null,
  fixedAllowance: values.fixedAllowances.length
    ? values.fixedAllowances.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2)
    : null,
  fixedAllowances: values.fixedAllowances,
  socialInsurance: values.insuranceSalary ? null : values.socialInsurance || null,
  insuranceSalary: values.insuranceSalary || null,
  allowanceNote: values.fixedAllowances
    .map((item) => item.name)
    .join(', ')
    .slice(0, 500),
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
        <div className="space-y-1.5">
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
        <div className="space-y-1.5">
          <Label htmlFor="terms-start">Giờ vào</Label>
          <Input id="terms-start" type="time" value={hours.start} onChange={(e) => set({ start: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="terms-end">Giờ ra</Label>
          <Input id="terms-end" type="time" value={hours.end} onChange={(e) => set({ end: e.target.value })} />
        </div>
        <div className="space-y-1.5">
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
          <div className="space-y-1.5">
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
  shiftTemplates = [],
  twoColumns = false,
}: {
  group: string
  values: TermsValues
  onChange: (values: TermsValues) => void
  /** Mức đã có thì không đổi ngày hiệu lực (ngày mới là một mức mới). */
  dateLocked: boolean
  /** Popup rộng tự đặt `ScheduleFields` ở hàng riêng. */
  hideSchedule?: boolean
  shiftTemplates?: { id: string; name: string; startTime: string; endTime: string; active: boolean }[]
  twoColumns?: boolean
}) {
  const set = (patch: Partial<TermsValues>) => onChange({ ...values, ...patch })
  return (
    <div className={twoColumns ? 'grid gap-x-4 gap-y-3 sm:grid-cols-2' : 'space-y-3'}>
      <div className="space-y-1.5">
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
        <div className={twoColumns ? 'space-y-3 sm:col-span-2' : 'space-y-3'}>
          <div className="space-y-1.5">
            <Label htmlFor="terms-hourly">Đơn giá giờ mặc định (đồng)</Label>
            <Input
              id="terms-hourly"
              type="number"
              min="0"
              value={values.hourlyRate}
              onChange={(e) => set({ hourlyRate: e.target.value })}
            />
          </div>
          {shiftTemplates
            .filter((template) => template.active || values.shiftHourlyRates[template.id] !== undefined)
            .map((template) => (
              <div key={template.id} className="space-y-1.5">
                <Label htmlFor={`terms-shift-${template.id}`}>
                  {template.name} · {template.startTime}–{template.endTime}
                  {!template.active && ' (ngừng sử dụng)'}
                </Label>
                <Input
                  id={`terms-shift-${template.id}`}
                  type="number"
                  min="0"
                  placeholder="Dùng đơn giá mặc định"
                  value={values.shiftHourlyRates[template.id] ?? ''}
                  onChange={(e) =>
                    set({ shiftHourlyRates: { ...values.shiftHourlyRates, [template.id]: e.target.value } })
                  }
                />
              </div>
            ))}
          {shiftTemplates.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Để trống để dùng đơn giá giờ mặc định. Lương ca tính theo giờ làm thực tế.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="terms-monthly">Lương tháng (đồng)</Label>
            <Input
              id="terms-monthly"
              type="number"
              min="0"
              value={values.monthlySalary}
              onChange={(e) => set({ monthlySalary: e.target.value })}
            />
          </div>
          <p className={twoColumns ? 'text-sm text-muted-foreground sm:col-span-2' : 'text-sm text-muted-foreground'}>
            Đơn giá tăng ca được tính từ lương và giờ làm chuẩn của từng tháng.
          </p>
        </>
      )}
      <div className={twoColumns ? 'space-y-2 sm:col-span-2' : 'space-y-2'}>
        <Label>Phụ cấp cố định</Label>
        {values.fixedAllowances.map((item, index) => (
          <div key={index} className="flex gap-2">
            <Input
              aria-label={`Tên phụ cấp ${index + 1}`}
              placeholder="Tên phụ cấp"
              value={item.name}
              onChange={(e) =>
                set({
                  fixedAllowances: values.fixedAllowances.map((v, i) =>
                    i === index ? { ...v, name: e.target.value } : v,
                  ),
                })
              }
            />
            <Input
              aria-label={`Số tiền phụ cấp ${index + 1}`}
              type="number"
              min="0"
              placeholder="Số tiền"
              value={item.amount}
              onChange={(e) =>
                set({
                  fixedAllowances: values.fixedAllowances.map((v, i) =>
                    i === index ? { ...v, amount: e.target.value } : v,
                  ),
                })
              }
            />
            <button
              type="button"
              aria-label={`Xóa phụ cấp ${index + 1}`}
              onClick={() => set({ fixedAllowances: values.fixedAllowances.filter((_, i) => i !== index) })}
            >
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          className="text-sm text-primary underline"
          onClick={() => set({ fixedAllowances: [...values.fixedAllowances, { name: '', amount: '' }] })}
        >
          Thêm phụ cấp
        </button>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="terms-social-insurance">Lương làm căn cứ đóng BHXH (đồng)</Label>
        <Input
          id="terms-social-insurance"
          type="number"
          min="0"
          value={values.insuranceSalary}
          onChange={(e) => set({ insuranceSalary: e.target.value, socialInsurance: '' })}
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Người lao động đóng BHXH bằng 8% mức lương căn cứ.
          {values.insuranceSalary &&
            ` Dự tính: ${new Intl.NumberFormat('vi-VN').format(Math.round(Number(values.insuranceSalary) * 0.08))} ₫/tháng.`}
          {!values.insuranceSalary &&
            values.socialInsurance &&
            ` Khoản nhập trước đây: ${new Intl.NumberFormat('vi-VN').format(Number(values.socialInsurance))} ₫/tháng; nhập mức căn cứ để thay thế.`}
        </p>
      </div>
      {group !== 'customer_service' && !hideSchedule && <ScheduleFields values={values} onChange={onChange} />}
    </div>
  )
}
