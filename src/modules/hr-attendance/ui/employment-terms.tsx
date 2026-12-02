'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDateVN } from '@/domain/dates'
import { saveTermsAction } from '../actions'
import type { EmploymentTerms } from '../index'

type Day = { start: string; end: string; breakMinutes: number; breakStart?: string }
export function EmploymentTermsPanel({
  employeeId,
  group,
  terms,
  canEdit,
}: {
  employeeId: string
  group: string
  terms: EmploymentTerms[]
  canEdit: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState(false),
    [error, setError] = useState(''),
    [pending, start] = useTransition()
  const [effectiveDate, setDate] = useState(''),
    [hourlyRate, setHourly] = useState(''),
    [monthlySalary, setMonthly] = useState(''),
    [overtimeRate, setOvertime] = useState(''),
    [fixedAllowance, setAllowance] = useState('')
  const [schedule, setSchedule] = useState<Record<string, Day | null>>({
    '0': null,
    '1': { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' },
    '2': { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' },
    '3': { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' },
    '4': { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' },
    '5': { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' },
    '6': null,
  })
  const router = useRouter()
  const save = () =>
    start(async () => {
      const result = await saveTermsAction({
        employeeId,
        effectiveDate,
        hourlyRate: hourlyRate || null,
        monthlySalary: monthlySalary || null,
        overtimeRate: overtimeRate || null,
        fixedAllowance: fixedAllowance || null,
        weeklySchedule: group === 'housekeeping' ? schedule : null,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      router.refresh()
    })
  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex justify-between">
        <h2 className="text-lg font-semibold">Mức lương và lịch chuẩn</h2>
        {canEdit && (
          <Button
            onClick={() => {
              setEditing(false)
              setDate('')
              setHourly('')
              setMonthly('')
              setOvertime('')
              setAllowance('')
              setError('')
              setOpen(true)
            }}
          >
            Thêm mức lương
          </Button>
        )}
      </div>
      {terms.map((term) => (
        <div key={term.id} className="rounded border p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span>
              Từ {formatDateVN(term.effectiveDate)}:{' '}
              {term.hourlyRate
                ? `${Number(term.hourlyRate).toLocaleString('vi-VN')} đ/giờ`
                : `${term.monthlySalary ? Number(term.monthlySalary).toLocaleString('vi-VN') : '—'} đ/tháng`}{' '}
              {term.fixedAllowance && `· Phụ cấp ${Number(term.fixedAllowance).toLocaleString('vi-VN')} đ`}
            </span>
            {canEdit && (
              <Button
                variant="ghost"
                onClick={() => {
                  setEditing(true)
                  setDate(term.effectiveDate)
                  setHourly(term.hourlyRate ?? '')
                  setMonthly(term.monthlySalary ?? '')
                  setOvertime(term.overtimeRate ?? '')
                  setAllowance(term.fixedAllowance ?? '')
                  if (term.weeklySchedule) setSchedule(term.weeklySchedule)
                  setError('')
                  setOpen(true)
                }}
              >
                Sửa
              </Button>
            )}
          </div>
          {term.weeklySchedule && (
            <details className="mt-2">
              <summary>Lịch chuẩn</summary>
              {['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'].map((name, index) => {
                const day = term.weeklySchedule?.[String(index)]
                return (
                  <p key={name}>
                    {name}:{' '}
                    {day
                      ? `${day.start} – ${day.end}, nghỉ ${day.breakMinutes} phút${day.breakStart ? ` từ ${day.breakStart}` : ''}`
                      : 'Không tính vào công chuẩn'}
                  </p>
                )
              })}
            </details>
          )}
        </div>
      ))}
      {open && (
        <FormDialog title={editing ? 'Sửa mức lương' : 'Thêm mức lương'} open onOpenChange={setOpen} size="md">
          <div className="space-y-3">
            <div>
              <Label htmlFor="terms-date">Ngày hiệu lực</Label>
              <Input
                id="terms-date"
                disabled={editing}
                type="date"
                value={effectiveDate}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            {group === 'customer_service' ? (
              <div>
                <Label htmlFor="terms-hourly">Đơn giá giờ (đồng)</Label>
                <Input
                  id="terms-hourly"
                  type="number"
                  min="0"
                  value={hourlyRate}
                  onChange={(e) => setHourly(e.target.value)}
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
                    value={monthlySalary}
                    onChange={(e) => setMonthly(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Đơn giá tăng ca/giờ</Label>
                  <Input type="number" min="0" value={overtimeRate} onChange={(e) => setOvertime(e.target.value)} />
                </div>
                <div>
                  <Label>Phụ cấp cố định</Label>
                  <Input type="number" min="0" value={fixedAllowance} onChange={(e) => setAllowance(e.target.value)} />
                </div>
                <h3 className="font-semibold">Lịch chuẩn tính lương theo tuần</h3>
                <p className="text-sm text-muted-foreground">
                  Chọn các ngày dùng tính công chuẩn và giờ chuẩn. Ngày nghỉ thực tế được ghi trong Chấm công.
                </p>
                {['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'].map((name, i) => {
                  const key = String(i),
                    day = schedule[key]
                  return (
                    <div key={key} className="flex flex-wrap items-center gap-2">
                      <label className="w-24">
                        <input
                          type="checkbox"
                          checked={!!day}
                          onChange={(e) =>
                            setSchedule((s) => ({
                              ...s,
                              [key]: e.target.checked
                                ? { start: '08:00', end: '17:00', breakMinutes: 60, breakStart: '12:00' }
                                : null,
                            }))
                          }
                        />{' '}
                        {name}
                      </label>
                      {day && (
                        <>
                          <Input
                            aria-label={`${name} bắt đầu`}
                            className="w-28"
                            type="time"
                            value={day.start}
                            onChange={(e) => setSchedule((s) => ({ ...s, [key]: { ...day, start: e.target.value } }))}
                          />
                          <Input
                            aria-label={`${name} kết thúc`}
                            className="w-28"
                            type="time"
                            value={day.end}
                            onChange={(e) => setSchedule((s) => ({ ...s, [key]: { ...day, end: e.target.value } }))}
                          />
                          <Input
                            aria-label={`${name} nghỉ phút`}
                            className="w-24"
                            type="number"
                            min="0"
                            value={day.breakMinutes}
                            onChange={(e) =>
                              setSchedule((s) => ({ ...s, [key]: { ...day, breakMinutes: Number(e.target.value) } }))
                            }
                          />{' '}
                          phút nghỉ
                          {day.breakMinutes > 0 && (
                            <>
                              <span>Từ</span>
                              <Input
                                aria-label={`${name} bắt đầu nghỉ`}
                                className="w-28"
                                type="time"
                                value={day.breakStart ?? ''}
                                onChange={(e) =>
                                  setSchedule((s) => ({ ...s, [key]: { ...day, breakStart: e.target.value } }))
                                }
                              />
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
              </>
            )}
            {error && <p className="text-destructive">{error}</p>}
            <Button disabled={pending} onClick={save}>
              Lưu
            </Button>
          </div>
        </FormDialog>
      )}
    </section>
  )
}
