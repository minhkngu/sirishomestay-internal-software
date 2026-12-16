'use client'
import { formatDateVN } from '@/domain/dates'
import { TimeField } from '@/components/time-field'
import { RowRemoveButton } from '@/components/row-actions'
import { DateField } from '@/components/date-field'
import { PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { DEFAULT_SOCIAL_INSURANCE_RATE, estimateSocialInsurance } from '@/domain/hr-insurance'
import { formatVND, toMoneyInputValue } from '@/domain/money'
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
  socialInsuranceRate: string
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
  socialInsuranceRate: DEFAULT_SOCIAL_INSURANCE_RATE,
  fixedAllowances: [],
  allowanceNote: '',
  daysOff: '',
  hours: WORKDAY,
})

export const toTermsValues = (term: EmploymentTerms): TermsValues => ({
  effectiveDate: term.effectiveDate,
  hourlyRate: toMoneyInputValue(term.hourlyRate),
  shiftHourlyRates: Object.fromEntries(
    Object.entries(term.shiftHourlyRates ?? {}).map(([id, value]) => [id, toMoneyInputValue(value)]),
  ),
  monthlySalary: toMoneyInputValue(term.monthlySalary),
  overtimeRate: term.overtimeRate ?? '',
  fixedAllowance: term.fixedAllowance ?? '',
  socialInsurance: term.socialInsurance ?? '',
  insuranceSalary: toMoneyInputValue(term.insuranceSalary),
  // "8.00" → "8"
  socialInsuranceRate: String(Number(term.socialInsuranceRate ?? DEFAULT_SOCIAL_INSURANCE_RATE)),
  fixedAllowances: term.fixedAllowances?.length
    ? term.fixedAllowances.map((item) => ({ ...item, amount: toMoneyInputValue(item.amount) }))
    : term.fixedAllowance
      ? [{ name: term.allowanceNote || 'Phụ cấp cố định', amount: toMoneyInputValue(term.fixedAllowance) }]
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
  socialInsuranceRate: values.socialInsuranceRate || DEFAULT_SOCIAL_INSURANCE_RATE,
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
    <div className="space-y-3">
      <h3 className="font-semibold">Ngày nghỉ và giờ làm cố định</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2 sm:max-w-[calc(50%-0.375rem)]">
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
          <TimeField
            id="terms-start"
            ariaLabel="Giờ vào"
            value={hours.start}
            onValueChange={(start) => set({ start })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="terms-end">Giờ ra</Label>
          <TimeField id="terms-end" ariaLabel="Giờ ra" value={hours.end} onValueChange={(end) => set({ end })} />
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
            <TimeField
              id="terms-break-start"
              ariaLabel="Nghỉ từ"
              value={hours.breakStart ?? ''}
              onValueChange={(breakStart) => set({ breakStart })}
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
        {dateLocked ? (
          <Input id="terms-date" disabled value={formatDateVN(values.effectiveDate || null)} />
        ) : (
          <DateField
            id="terms-date"
            ariaLabel="Ngày hiệu lực"
            value={values.effectiveDate}
            onValueChange={(effectiveDate) => set({ effectiveDate })}
          />
        )}
      </div>
      {group === 'customer_service' ? (
        <div className={twoColumns ? 'space-y-3 sm:col-span-2' : 'space-y-3'}>
          <div className="space-y-1.5">
            <Label htmlFor="terms-hourly">Đơn giá giờ mặc định (đồng)</Label>
            <MoneyInput
              id="terms-hourly"
              value={values.hourlyRate}
              onValueChange={(hourlyRate) => set({ hourlyRate })}
            />
          </div>
          {shiftTemplates.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium">Đơn giá theo ca (đồng)</p>
              <div className="divide-y divide-border/60 border-y border-border/60">
                {shiftTemplates
                  .filter((template) => template.active || values.shiftHourlyRates[template.id] !== undefined)
                  .map((template) => (
                    <div key={template.id} className="flex items-center justify-between gap-3 py-1.5">
                      <Label htmlFor={`terms-shift-${template.id}`} className="font-normal">
                        {template.name.includes(template.startTime)
                          ? template.name
                          : `${template.name} · ${template.startTime}–${template.endTime}`}
                        {!template.active && ' (ngừng sử dụng)'}
                      </Label>
                      <MoneyInput
                        id={`terms-shift-${template.id}`}
                        className="h-8 w-40 text-right"
                        placeholder="Mặc định"
                        value={values.shiftHourlyRates[template.id] ?? ''}
                        onValueChange={(next) =>
                          set({ shiftHourlyRates: { ...values.shiftHourlyRates, [template.id]: next } })
                        }
                      />
                    </div>
                  ))}
              </div>
            </div>
          )}
          {shiftTemplates.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Để trống thì dùng đơn giá mặc định. Lương ca tính theo giờ làm thực tế; tăng ca tính theo giá của ca trùng
              giờ.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="terms-monthly">Lương tháng (đồng)</Label>
            <MoneyInput
              id="terms-monthly"
              value={values.monthlySalary}
              onValueChange={(monthlySalary) => set({ monthlySalary })}
            />
          </div>
          <p className={twoColumns ? 'text-sm text-muted-foreground sm:col-span-2' : 'text-sm text-muted-foreground'}>
            Đơn giá tăng ca được tính từ lương và giờ làm chuẩn của từng tháng.
          </p>
        </>
      )}
      <div className={twoColumns ? 'space-y-2 sm:col-span-2' : 'space-y-2'}>
        <Label>Phụ cấp cố định</Label>
        {/* Hai cột như phần trên để ô tên và ô số tiền thẳng hàng với các ô khác. */}
        {values.fixedAllowances.length > 0 && (
          // Tiêu đề cột để không nhập số tiền vào ô tên.
          <div aria-hidden className="grid grid-cols-2 gap-x-4 text-xs text-muted-foreground">
            <span>Tên phụ cấp</span>
            <span>Số tiền (đồng)</span>
          </div>
        )}
        {values.fixedAllowances.map((item, index) => (
          <div key={index} className="grid grid-cols-2 gap-x-4">
            <Input
              aria-label={`Tên phụ cấp ${index + 1}`}
              placeholder="Ví dụ: Xăng xe"
              value={item.name}
              onChange={(e) =>
                set({
                  fixedAllowances: values.fixedAllowances.map((v, i) =>
                    i === index ? { ...v, name: e.target.value } : v,
                  ),
                })
              }
            />
            <div className="flex gap-2">
              <MoneyInput
                aria-label={`Số tiền phụ cấp ${index + 1}`}
                placeholder="Ví dụ: 500,000"
                value={item.amount}
                onValueChange={(amount) =>
                  set({
                    fixedAllowances: values.fixedAllowances.map((v, i) => (i === index ? { ...v, amount } : v)),
                  })
                }
              />
              <RowRemoveButton
                label={`Xóa phụ cấp ${index + 1}`}
                onClick={() => set({ fixedAllowances: values.fixedAllowances.filter((_, i) => i !== index) })}
              />
            </div>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => set({ fixedAllowances: [...values.fixedAllowances, { name: '', amount: '' }] })}
        >
          <Plus />
          Thêm phụ cấp
        </Button>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="terms-social-insurance">Lương làm căn cứ đóng BHXH (đồng)</Label>
        <MoneyInput
          id="terms-social-insurance"
          value={values.insuranceSalary}
          onValueChange={(insuranceSalary) => set({ insuranceSalary, socialInsurance: '' })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="terms-insurance-rate">Tỷ lệ người lao động đóng (%)</Label>
        <Input
          id="terms-insurance-rate"
          inputMode="decimal"
          value={values.socialInsuranceRate}
          onChange={(e) => set({ socialInsuranceRate: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })}
        />
      </div>
      {(values.insuranceSalary || values.socialInsurance) && (
        <p className={twoColumns ? 'text-xs text-muted-foreground sm:col-span-2' : 'text-xs text-muted-foreground'}>
          {values.insuranceSalary
            ? `BHXH dự tính: ${formatVND(estimateSocialInsurance(values.insuranceSalary, values.socialInsuranceRate))} ₫/tháng.`
            : `Khoản nhập trước đây: ${formatVND(Number(values.socialInsurance))} ₫/tháng; nhập mức căn cứ để thay thế.`}
        </p>
      )}
      {group !== 'customer_service' && !hideSchedule && <ScheduleFields values={values} onChange={onChange} />}
    </div>
  )
}
