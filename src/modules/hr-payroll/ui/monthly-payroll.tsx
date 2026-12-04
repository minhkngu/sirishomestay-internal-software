'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Eye } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DepartmentHeading } from '@/components/department-heading'
import { FormDialog } from '@/components/form-dialog'
import { EmptyState } from '@/components/list/empty-state'
import { MonthSwitcher } from '@/components/list/month-switcher'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { EMPLOYEE_GROUPS } from '@/domain/hr-labels'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import type { EmployeeOption } from '@/modules/hr'
import { finalizePayrollAction } from '../actions'
import type { EditableAdjustment } from '../domain/adjustment-edit'
import { payrollColumnOf, toPayrollColumns, type PayrollColumns } from '../domain/payroll-columns'
import type { FinalizedPayroll, PayrollDraft } from '../index'
import { AdjustmentDialog, ReopenDialog, type AdjustmentKind, type ViolationRule } from './adjustment-dialog'
import { PayrollRowDetail, signedMoney } from './payroll-row-detail'
import { PayrollSourceCell } from './payroll-source-cell'
import { exportPayrollImage } from './export-payroll-image'

const COLUMNS = [
  ['work', 'Lương công'],
  ['allowance', 'Phụ cấp'],
  ['overtime', 'Tăng ca'],
  ['bonus', 'Thưởng'],
  ['adjustment', 'Điều chỉnh'],
  ['deduction', 'Trừ'],
  ['advance', 'Ứng'],
] as const
const GRID =
  'grid grid-cols-6 items-center gap-x-3 px-4 py-2.5 xl:grid-cols-[minmax(12rem,1.6fr)_repeat(8,minmax(0,1fr))_2rem]'
const AMOUNT = 'text-right tabular-nums'

/** Điện thoại: tên, còn trả, nút ở dòng trên; các khoản nằm các dòng dưới. */
function Row({
  name,
  columns,
  payable,
  action,
  className,
  renderValue,
}: {
  name: React.ReactNode
  columns: ReturnType<typeof toPayrollColumns>
  payable: number
  action?: React.ReactNode
  className?: string
  renderValue?: (column: keyof PayrollColumns, label: string, text: string) => React.ReactNode
}) {
  return (
    <div role="row" className={cn(GRID, className)}>
      <div role="cell" className="col-span-3 truncate xl:col-span-1">
        {name}
      </div>
      {COLUMNS.map(([key, label]) => (
        <div
          key={key}
          role="cell"
          className={cn(AMOUNT, 'order-2 col-span-2 mt-1 text-xs xl:order-none xl:col-span-1 xl:mt-0 xl:text-sm')}
        >
          <span className="block text-muted-foreground xl:hidden">{label}</span>
          {renderValue ? renderValue(key, label, signedMoney(columns[key])) : signedMoney(columns[key])}
        </div>
      ))}
      <div role="cell" className={cn(AMOUNT, 'order-1 col-span-2 font-semibold xl:order-none xl:col-span-1')}>
        {signedMoney(payable)}
      </div>
      <div role="cell" className="order-1 flex justify-end xl:order-none">
        {action}
      </div>
    </div>
  )
}

export function MonthlyPayroll({
  month,
  payroll,
  advances,
  violations,
  employees,
  rules,
  adjustments,
  versions,
  canEdit,
  canViewEmployees,
  canViewAttendance,
}: {
  month: string
  payroll: PayrollDraft | FinalizedPayroll
  advances: { id: string; employeeId: string; paidOn: string; remaining: string }[]
  violations: { id: string; ruleAmountSnapshot?: string | null }[]
  employees: EmployeeOption[]
  rules: ViolationRule[]
  adjustments: EditableAdjustment[]
  versions: { id: string; version: number; status: string; reopenReason: string | null; snapshot: unknown }[]
  canEdit: boolean
  canViewEmployees: boolean
  canViewAttendance: boolean
}) {
  const finalized = 'status' in payroll,
    draft = finalized ? payroll.snapshot : payroll
  const [open, setOpen] = useState<string | null>(null)
  const [adjustment, setAdjustment] = useState<{ kind?: AdjustmentKind; employeeId?: string } | null>(null)
  const [reopening, setReopening] = useState(false)
  const [editing, setEditing] = useState<EditableAdjustment | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const finalize = () =>
    transition(async () => {
      const result = await finalizePayrollAction(month)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setError('')
      toast.success('Đã chốt kỳ')
      router.refresh()
    })

  const rows = draft.employees.map((employee) => ({ employee, columns: toPayrollColumns(employee.lines) }))
  const totals = toPayrollColumns(draft.employees.flatMap((employee) => employee.lines))
  const groupOf = (id: string) => employees.find((e) => e.id === id)?.group
  const sections = [
    ...EMPLOYEE_GROUPS,
    // Bản chụp kỳ đã chốt có thể còn người không còn trong danh sách; không được để rơi khỏi bảng.
    { value: 'other', label: 'Khác' },
  ]
    .map((group) => {
      const members = rows.filter(({ employee }) => {
        const value = groupOf(employee.employeeId)
        return EMPLOYEE_GROUPS.some((g) => g.value === value) ? value === group.value : group.value === 'other'
      })
      return {
        ...group,
        members,
        columns: toPayrollColumns(members.flatMap(({ employee }) => employee.lines)),
        payable: members.reduce((sum, { employee }) => sum + employee.payable, 0),
      }
    })
    .filter((section) => section.members.length > 0)
  const [year, number] = month.split('-').map(Number)
  const detail = rows.find((row) => row.employee.employeeId === open)
  // Form mở từ popup chi tiết phải nằm trong popup đó, nếu không bấm vào form sẽ đóng popup.
  const forms = (
    <>
      {adjustment && (
        <AdjustmentDialog
          month={month}
          kind={adjustment.kind}
          employeeId={adjustment.employeeId}
          employees={employees}
          rules={rules}
          onClose={() => setAdjustment(null)}
        />
      )}
      {editing && (
        <AdjustmentDialog
          month={month}
          kind={editing.kind === 'bonus' ? 'bonus' : 'allowance'}
          editing={editing}
          employees={employees}
          rules={rules}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bảng lương"
        action={
          canEdit ? (
            <>
              {finalized ? (
                <Button variant="outline" onClick={() => setReopening(true)}>
                  Mở lại kỳ
                </Button>
              ) : (
                <Button
                  disabled={pending || draft.missing.length > 0 || draft.employees.length === 0}
                  onClick={() => setConfirming(true)}
                >
                  Chốt kỳ
                </Button>
              )}
            </>
          ) : undefined
        }
      />
      <SummaryStrip
        items={[
          { label: 'Còn phải trả', value: formatVND(draft.total), unit: '₫' },
          { label: 'Nhân viên', value: String(draft.employees.length), unit: 'người' },
          { label: 'Ứng thu hồi', value: formatVND(Math.abs(totals.advance)), unit: '₫' },
          { label: 'Thiếu dữ liệu', value: String(draft.missing.length), unit: 'mục' },
        ]}
      />
      {draft.missing.length > 0 && (
        <div className="rounded-2xl border border-destructive p-3 text-sm">
          <strong>Chưa thể chốt</strong>
          <ul className="list-disc pl-5">
            {draft.missing.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <MonthSwitcher month={month} basePath="/hr/payroll" />
        <span className="rounded-full border border-border/80 bg-muted px-3 py-1 text-xs font-medium">
          {finalized ? `Đã chốt · phiên bản ${payroll.version}` : 'Bản nháp'}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <EmptyState title="Chưa có nhân viên để tính lương" />
      ) : (
        <div role="table" className="overflow-hidden rounded-2xl border border-border/80 bg-card text-sm">
          <div role="row" className={cn(GRID, 'hidden text-[13px] text-muted-foreground xl:grid')}>
            <div role="columnheader">Nhân viên</div>
            {[...COLUMNS.map(([, label]) => label), 'Còn trả'].map((label) => (
              <div key={label} role="columnheader" className="text-right">
                {label}
              </div>
            ))}
            <div role="columnheader" aria-label="Thao tác" />
          </div>
          {sections.map((section) => (
            <div key={section.value} role="rowgroup" aria-label={section.label}>
              <div role="row" className="border-t border-border bg-muted px-4 py-2">
                <div role="cell">
                  <DepartmentHeading group={section.value} label={section.label} count={section.members.length} />
                </div>
              </div>
              {section.members.map(({ employee, columns }) => (
                <div key={employee.employeeId} role="rowgroup" className="border-t border-border/60">
                  <Row
                    columns={columns}
                    payable={employee.payable}
                    renderValue={(column, label, text) =>
                      // Thưởng và điều chỉnh sửa trong popup: hai cột này không dẫn đi đâu.
                      column === 'bonus' || column === 'adjustment' ? (
                        text
                      ) : (
                        <PayrollSourceCell
                          title={label}
                          text={text}
                          lines={employee.lines.filter((line) => payrollColumnOf(line.kind) === column)}
                          employeeId={employee.employeeId}
                          month={month}
                          advances={advances}
                          allowed={{
                            employee: canViewEmployees,
                            timesheet: canViewAttendance,
                            overtime: canViewAttendance,
                            leaves: canViewAttendance,
                            violations: true,
                            advances: true,
                          }}
                        />
                      )
                    }
                    name={
                      <span className="font-medium" title={employee.fullName}>
                        {employee.fullName}
                      </span>
                    }
                    action={
                      canEdit && !finalized ? (
                        <RowEditButton
                          label={`Sửa lương ${employee.fullName}`}
                          onClick={() => setOpen(employee.employeeId)}
                        />
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Xem lương ${employee.fullName}`}
                          title="Xem"
                          onClick={() => setOpen(employee.employeeId)}
                        >
                          <Eye className="size-4" />
                        </Button>
                      )
                    }
                  />
                </div>
              ))}
              <Row
                className="border-t border-border/60 font-medium"
                name={`Cộng ${section.label.toLowerCase()}`}
                columns={section.columns}
                payable={section.payable}
              />
            </div>
          ))}
          <Row
            className="border-t border-border bg-muted/50 font-medium"
            name="Tổng cộng"
            columns={totals}
            payable={draft.total}
          />
        </div>
      )}
      {versions.length > 0 && (
        <details className="rounded-2xl border border-border/80 p-3 text-sm">
          <summary className="cursor-pointer">Lịch sử phiên bản</summary>
          {versions.map((version) => {
            const previous = version.snapshot as PayrollDraft
            return (
              <details key={version.id} className="border-t border-border/60 py-2">
                <summary className="cursor-pointer">
                  Phiên bản {version.version}:{' '}
                  {version.status === 'finalized' ? 'Đã chốt' : `Đã mở lại — ${version.reopenReason ?? ''}`}
                </summary>
                {previous.employees.map((employee) => (
                  <div key={employee.employeeId} className="py-2">
                    <strong>
                      {employee.fullName} · {signedMoney(employee.payable)} ₫
                    </strong>
                    {employee.lines.map((line, index) => (
                      <p key={index} className="tabular-nums">
                        {line.description}: {signedMoney(line.amount)} ₫
                        {line.effectiveDate && `, mức hiệu lực ${formatDateVN(line.effectiveDate)}`}
                      </p>
                    ))}
                  </div>
                ))}
              </details>
            )
          })}
        </details>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Chốt kỳ lương tháng ${number}/${year}?`}
        description="Số liệu của kỳ được giữ nguyên cho tới khi mở lại."
        confirmLabel="Chốt kỳ"
        onConfirm={finalize}
      />
      {detail ? (
        <FormDialog
          open
          title={`${detail.employee.fullName} · tháng ${number}/${year}`}
          onOpenChange={(value) => {
            if (!value) setOpen(null)
          }}
        >
          <PayrollRowDetail
            employee={detail.employee}
            violations={violations}
            canRecordViolation={rules.some((rule) => rule.active)}
            adjustments={canEdit && !finalized ? adjustments : []}
            onEdit={setEditing}
            onRecord={canEdit ? (kind) => setAdjustment({ kind, employeeId: detail.employee.employeeId }) : undefined}
          />
          <Button
            variant="outline"
            onClick={() => {
              try {
                exportPayrollImage(detail.employee, month, finalized)
              } catch {
                toast.error('Không thể xuất ảnh phiếu lương')
              }
            }}
          >
            Xuất ảnh phiếu lương
          </Button>
          {forms}
        </FormDialog>
      ) : (
        forms
      )}
      {reopening && <ReopenDialog month={month} onClose={() => setReopening(false)} />}
    </div>
  )
}
