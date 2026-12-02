'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  finalizePayrollAction,
  reopenPayrollAction,
  recordAllowanceAction,
  recordSalaryAdvanceAction,
  recordViolationAction,
} from '../actions'
import type { FinalizedPayroll, PayrollDraft } from '../index'
import type { EmployeeOption } from '@/modules/hr'
import { ATTENDANCE_KIND_LABELS } from '@/domain/hr-labels'

type Rule = { id: string; code: string; name: string; amount: string; active: boolean }
export function MonthlyPayroll({
  month,
  payroll,
  advances,
  violations,
  employees,
  rules,
  versions,
  attendance,
  canEdit,
  canViewEmployees,
  canViewAttendance,
}: {
  month: string
  payroll: PayrollDraft | FinalizedPayroll
  advances: { id: string; employeeId: string; paidOn: string; remaining: string }[]
  violations: { id: string; ruleAmountSnapshot?: string | null }[]
  employees: EmployeeOption[]
  rules: Rule[]
  versions: { id: string; version: number; status: string; reopenReason: string | null; snapshot: unknown }[]
  attendance: { id: string; employeeId: string; day: string; kind: string }[]
  canEdit: boolean
  canViewEmployees: boolean
  canViewAttendance: boolean
}) {
  const finalized = 'status' in payroll,
    draft = finalized ? payroll.snapshot : payroll
  const [popup, setPopup] = useState<'advance' | 'violation' | 'allowance' | 'reopen' | null>(null)
  const [employeeId, setEmployee] = useState(employees[0]?.id ?? ''),
    [day, setDay] = useState(`${month}-01`),
    [amount, setAmount] = useState(''),
    [description, setDescription] = useState(''),
    [ruleId, setRuleId] = useState(rules.find((rule) => rule.active)?.id ?? ''),
    [startMonth, setStartMonth] = useState(month)
  const [attendanceId, setAttendanceId] = useState('')
  const [error, setError] = useState(''),
    [pending, transition] = useTransition()
  const router = useRouter()
  const openPopup = (kind: 'advance' | 'violation' | 'allowance' | 'reopen') => {
    setEmployee(employees[0]?.id ?? '')
    setDay(`${month}-01`)
    setAmount('')
    setDescription('')
    setRuleId(rules.find((rule) => rule.active)?.id ?? '')
    setStartMonth(month)
    setAttendanceId('')
    setError('')
    setPopup(kind)
  }
  const submit = () =>
    transition(async () => {
      const result =
        popup === 'advance'
          ? await recordSalaryAdvanceAction({ employeeId, paidOn: day, amount, startMonth })
          : popup === 'violation'
            ? await recordViolationAction({
                employeeId,
                day,
                ruleId,
                attendanceId: attendanceId || null,
                note: description,
              })
            : popup === 'allowance'
              ? await recordAllowanceAction({ employeeId, day, amount, description })
              : await reopenPayrollAction({ month, reason: description })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setPopup(null)
      setError('')
      router.refresh()
    })
  const finalize = () =>
    transition(async () => {
      const result = await finalizePayrollAction(month)
      if (!result.ok) {
        setError(result.error)
        return
      }
      router.refresh()
    })
  const money = (value: number) => `${value.toLocaleString('vi-VN')} đ`
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <strong>{finalized ? `Đã chốt · phiên bản ${payroll.version}` : 'Bản nháp'}</strong>
        <span>Tổng còn phải trả: {money(draft.total)}</span>
        {canEdit &&
          (finalized ? (
            <Button variant="outline" onClick={() => openPopup('reopen')}>
              Mở lại kỳ
            </Button>
          ) : (
            <Button disabled={pending || draft.missing.length > 0 || draft.employees.length === 0} onClick={finalize}>
              Chốt kỳ
            </Button>
          ))}
      </div>
      {draft.employees.length === 0 && (
        <p className="text-sm text-muted-foreground">Chưa có nhân viên để tính lương.</p>
      )}
      {draft.missing.length > 0 && (
        <div className="rounded border border-destructive p-3">
          <strong>Chưa thể chốt</strong>
          <ul className="list-disc pl-5">
            {draft.missing.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <>
            <Button variant="outline" disabled={employees.length === 0} onClick={() => openPopup('advance')}>
              Ghi ứng lương
            </Button>
            <Button
              variant="outline"
              disabled={employees.length === 0 || !rules.some((rule) => rule.active)}
              onClick={() => openPopup('violation')}
            >
              Ghi vi phạm
            </Button>
            <Button variant="outline" disabled={employees.length === 0} onClick={() => openPopup('allowance')}>
              Ghi phụ cấp
            </Button>
          </>
        )}
      </div>
      {canEdit && employees.length > 0 && !rules.some((rule) => rule.active) && (
        <p className="text-sm text-muted-foreground">Chưa có quy chuẩn vi phạm đang sử dụng.</p>
      )}
      {draft.employees.map((employee) => (
        <details key={employee.employeeId} className="rounded-lg border p-3">
          <summary className="cursor-pointer font-semibold">
            {employee.fullName} · {money(employee.payable)}
          </summary>
          {canViewEmployees && (
            <Link className="mt-2 inline-block text-sm underline" href={`/hr/${employee.employeeId}`}>
              Hồ sơ và mức lương
            </Link>
          )}
          <div className="overflow-x-auto">
            <table className="mt-3 w-full text-left text-sm">
              <thead>
                <tr>
                  <th>Nội dung</th>
                  <th>Hiệu lực</th>
                  <th>Thời lượng</th>
                  <th>Số tiền</th>
                </tr>
              </thead>
              <tbody>
                {employee.lines.map((line, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-2">
                      {line.description}
                      {line.kind === 'violation' &&
                        line.sourceId &&
                        (() => {
                          const adjustment = violations.find((item) => item.id === line.sourceId)
                          return adjustment?.ruleAmountSnapshot ? (
                            <span className="block text-xs text-muted-foreground">
                              Mức quy chuẩn đã ghi: {Number(adjustment.ruleAmountSnapshot).toLocaleString('vi-VN')} đ
                            </span>
                          ) : null
                        })()}
                      {line.sourceId && (
                        <span className="block text-xs text-muted-foreground">
                          Nguồn: {line.sourceId}{' '}
                          {canViewAttendance &&
                            ['shift', 'holiday', 'variance', 'overtime', 'paid_leave'].includes(line.kind) && (
                              <Link className="underline" href={`/hr/attendance?month=${month}`}>
                                Xem chấm công
                              </Link>
                            )}
                        </span>
                      )}
                    </td>
                    <td>{line.effectiveDate ?? '—'}</td>
                    <td>{line.minutes != null ? `${line.minutes} phút` : '—'}</td>
                    <td>{money(line.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {advances
            .filter((advance) => advance.employeeId === employee.employeeId)
            .map((advance) => {
              const recovered = employee.advanceRecoveries.find((item) => item.advanceId === advance.id)?.amount ?? 0
              return (
                <p key={advance.id} className="pt-2 text-sm">
                  Ứng ngày {advance.paidOn}: đã thu {money(recovered)}, còn{' '}
                  {money(Math.max(0, Number(advance.remaining) - recovered))}
                </p>
              )
            })}
        </details>
      ))}
      {versions.length > 0 && (
        <details className="rounded-lg border p-3">
          <summary>Lịch sử phiên bản</summary>
          {versions.map((version) => {
            const previous = version.snapshot as PayrollDraft
            return (
              <details key={version.id} className="border-t py-2">
                <summary>
                  Phiên bản {version.version}:{' '}
                  {version.status === 'finalized' ? 'Đã chốt' : `Đã mở lại — ${version.reopenReason ?? ''}`}
                </summary>
                {previous.employees.map((employee) => (
                  <div key={employee.employeeId} className="py-2">
                    <strong>
                      {employee.fullName} · {money(employee.payable)}
                    </strong>
                    {employee.lines.map((line, index) => (
                      <p key={index}>
                        {line.description}: {money(line.amount)}{' '}
                        {line.effectiveDate && `· hiệu lực ${line.effectiveDate}`}
                      </p>
                    ))}
                  </div>
                ))}
              </details>
            )
          })}
        </details>
      )}
      {popup && (
        <FormDialog
          open
          title={
            {
              advance: 'Ghi ứng lương',
              violation: 'Ghi vi phạm',
              allowance: 'Ghi phụ cấp',
              reopen: 'Mở lại kỳ lương',
            }[popup]
          }
          onOpenChange={(open) => {
            if (!open) setPopup(null)
          }}
          size="sm"
        >
          <div className="space-y-3">
            {popup !== 'reopen' && (
              <>
                <div>
                  <Label>Nhân viên</Label>
                  <select
                    aria-label="Nhân viên"
                    className="w-full rounded border p-2"
                    value={employeeId}
                    onChange={(e) => {
                      setEmployee(e.target.value)
                      setAttendanceId('')
                    }}
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Ngày phát sinh</Label>
                  <Input
                    type="date"
                    value={day}
                    onChange={(e) => {
                      setDay(e.target.value)
                      setAttendanceId('')
                    }}
                  />
                </div>
              </>
            )}
            {popup === 'violation' && (
              <div>
                <Label>Quy chuẩn</Label>
                <select
                  aria-label="Quy chuẩn"
                  className="w-full rounded border p-2"
                  value={ruleId}
                  onChange={(e) => setRuleId(e.target.value)}
                >
                  {rules
                    .filter((r) => r.active)
                    .map((r) => (
                      <option value={r.id} key={r.id}>
                        {r.name} · {r.amount} đ
                      </option>
                    ))}
                </select>
              </div>
            )}
            {popup === 'violation' && (
              <div>
                <Label htmlFor="violation-attendance">Liên kết công thiếu (nếu có)</Label>
                <select
                  id="violation-attendance"
                  className="w-full rounded border p-2"
                  value={attendanceId}
                  onChange={(event) => setAttendanceId(event.target.value)}
                >
                  <option value="">Không liên kết</option>
                  {attendance
                    .filter((record) => record.employeeId === employeeId && record.day === day)
                    .map((record) => (
                      <option key={record.id} value={record.id}>
                        {record.day} · {ATTENDANCE_KIND_LABELS[record.kind] ?? record.kind}
                      </option>
                    ))}
                </select>
                <p className="text-xs text-muted-foreground">Công thiếu đã trừ theo phút sẽ không bị trừ lần hai.</p>
              </div>
            )}
            {['advance', 'allowance'].includes(popup) && (
              <div>
                <Label>Số tiền</Label>
                <Input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
            )}
            {popup === 'advance' && (
              <div>
                <Label>Kỳ bắt đầu thu hồi</Label>
                <Input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
              </div>
            )}
            {popup !== 'advance' && (
              <div>
                <Label>{popup === 'reopen' ? 'Lý do mở lại' : 'Nội dung'}</Label>
                <Input value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
            )}
            {error && <p className="text-destructive">{error}</p>}
            <Button disabled={pending} onClick={submit}>
              Lưu
            </Button>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
