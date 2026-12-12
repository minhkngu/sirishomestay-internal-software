'use client'
import { useState, useTransition } from 'react'
import { EyeIcon as Eye, ImageIcon as ImageDown, PaperPlaneTiltIcon as Send } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { DepartmentHeading } from '@/components/department-heading'
import { FormDialog } from '@/components/form-dialog'
import { EmptyState } from '@/components/list/empty-state'
import { useTableFilter } from '@/components/list/table-filter'
import { SummaryStrip } from '@/components/list/summary-strip'
import { RowEditButton } from '@/components/row-actions'
import { useTelegramEnabledEvents } from '@/components/telegram/telegram-share-button'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { notifyPayrollDisbursementAction } from '../actions'
import { formatDateVN } from '@/domain/dates'
import { EMPLOYEE_GROUPS } from '@/domain/hr-labels'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import type { EmployeeOption } from '@/modules/hr'
import type { EditableAdjustment } from '../domain/adjustment-edit'
import type { EmployeePayroll } from '../domain/payroll'
import { payrollColumnOf, toPayrollColumns, type PayrollColumns } from '../domain/payroll-columns'
import type { FinalizedPayroll, PayrollDraft } from '../index'
import { AdjustmentDialog, type AdjustmentKind, type ViolationRule } from './adjustment-dialog'
import { PayrollRowDetail, signedMoney } from './payroll-row-detail'
import { PayrollSourceCell } from './payroll-source-cell'
import { PayslipPreview } from './payslip-preview'

const COLUMNS = [
  ['work', 'Lương công'],
  ['allowance', 'Phụ cấp'],
  ['overtime', 'Tăng ca'],
  ['bonus', 'Thưởng'],
  ['adjustment', 'Điều chỉnh'],
  ['deduction', 'Trừ'],
  ['insurance', 'BHXH'],
  ['advance', 'Ứng'],
] as const
const GRID =
  'grid grid-cols-6 items-center gap-x-3 px-4 py-2.5 xl:min-w-[1200px] xl:grid-cols-[4rem_minmax(12rem,1.6fr)_repeat(9,minmax(0,1fr))]'
const AMOUNT = 'text-right tabular-nums'

/** Máy tính: nút ở cột đầu. Điện thoại: tên, nút, còn trả ở dòng trên; các khoản nằm các dòng dưới. */
function Row({
  name,
  columns,
  payable,
  action,
  renderValue,
}: {
  name: React.ReactNode
  columns: ReturnType<typeof toPayrollColumns>
  payable: number
  action?: React.ReactNode
  renderValue?: (column: keyof PayrollColumns, label: string, text: string) => React.ReactNode
}) {
  return (
    <div role="row" className={GRID}>
      <div role="cell" className="order-1 col-span-2 flex justify-end xl:order-none xl:justify-start xl:col-span-1">
        {action}
      </div>
      <div role="cell" className="col-span-2 truncate xl:col-span-1">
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
  const [imagePreview, setImagePreview] = useState<EmployeePayroll | null>(null)
  const [adjustment, setAdjustment] = useState<{ kind?: AdjustmentKind; employeeId?: string } | null>(null)
  const [editing, setEditing] = useState<EditableAdjustment | null>(null)
  const [notifyOpen, setNotifyOpen] = useState(false)
  const [notifyNote, setNotifyNote] = useState('')
  const [notifying, startNotify] = useTransition()
  const { data: enabledEvents = [] } = useTelegramEnabledEvents()

  const groupOf = (id: string) => employees.find((e) => e.id === id)?.group
  const { filtered, controls, active } = useTableFilter(draft.employees, [
    { id: 'employee', label: 'Nhân viên', value: (employee) => employee.fullName },
    {
      id: 'group',
      label: 'Bộ phận',
      value: (employee) => EMPLOYEE_GROUPS.find((g) => g.value === groupOf(employee.employeeId))?.label,
    },
    { id: 'payable', label: 'Còn trả', type: 'number', value: (employee) => employee.payable },
  ])
  const canNotifyPayroll = canEdit && filtered.length > 0 && enabledEvents.includes('payroll_disbursed')
  const rows = filtered.map((employee) => ({ employee, columns: toPayrollColumns(employee.lines) }))
  const filteredTotal = filtered.reduce((sum, employee) => sum + employee.payable, 0)
  const totals = toPayrollColumns(filtered.flatMap((employee) => employee.lines))
  const filteredMissing = filtered.flatMap((employee) =>
    employee.missing.map((reason) => `${employee.fullName}: ${reason}`),
  )
  // Ba ô sau cộng trừ ra đúng "Còn trả": thu nhập − khoản trừ − ứng lương.
  const withheld = totals.deduction + totals.insurance
  const income = filteredTotal - withheld - totals.advance
  const parts = (keys: (keyof PayrollColumns)[]) =>
    COLUMNS.filter(([key]) => keys.includes(key) && totals[key] !== 0)
      .map(([key, label]) => `${label} ${formatVND(Math.abs(totals[key]))}`)
      .join(' · ')
  const advanceLines = filtered.flatMap((employee) =>
    employee.lines.filter((line) => line.kind === 'advance').map(() => employee.employeeId),
  )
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
      <SummaryStrip
        items={[
          {
            label: 'Còn trả',
            value: formatVND(filteredTotal),
            unit: '₫',
            detail: `${filtered.length} nhân viên`,
          },
          {
            label: 'Thu nhập',
            value: formatVND(income),
            unit: '₫',
            detail: parts(['work', 'allowance', 'overtime', 'bonus', 'adjustment']),
          },
          {
            label: 'Khoản trừ',
            value: formatVND(Math.abs(withheld)),
            unit: '₫',
            detail: parts(['deduction', 'insurance']),
          },
          {
            label: 'Đã trừ ứng lương',
            value: formatVND(Math.abs(totals.advance)),
            unit: '₫',
            detail: advanceLines.length
              ? `${advanceLines.length} khoản · ${new Set(advanceLines).size} người`
              : undefined,
          },
          ...(filteredMissing.length
            ? [{ label: 'Thiếu dữ liệu', value: String(filteredMissing.length), unit: 'mục' }]
            : []),
        ]}
      />
      {filteredMissing.length > 0 && (
        <div className="rounded-2xl border border-destructive p-3 text-sm">
          <strong>Cần bổ sung dữ liệu</strong>
          <ul className="list-disc pl-5">
            {filteredMissing.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {controls}
        {canNotifyPayroll && (
          <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setNotifyOpen(true)}>
            <Send className="mr-1.5 size-3.5" />
            Báo chi lương
          </Button>
        )}
      </div>
      <FormDialog
        open={notifyOpen}
        onOpenChange={setNotifyOpen}
        title={`Báo chi lương tháng ${String(number).padStart(2, '0')}/${year}`}
        description="Gửi tóm tắt bảng lương đang xem vào nhóm Telegram đã cấu hình."
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-sm space-y-1">
            <p>
              Nhân sự: <strong>{filtered.length}</strong> người
            </p>
            <p>
              Tổng còn trả: <strong className="tabular-nums">{formatVND(filteredTotal)}</strong>
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="payroll-notify-note">Ghi chú (tuỳ chọn)</Label>
            <Textarea
              id="payroll-notify-note"
              rows={2}
              placeholder="Ví dụ: Đã chuyển khoản lương đợt 1"
              value={notifyNote}
              onChange={(e) => setNotifyNote(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setNotifyOpen(false)}>
              Huỷ
            </Button>
            <Button
              type="button"
              disabled={notifying}
              onClick={() =>
                startNotify(async () => {
                  const res = await notifyPayrollDisbursementAction({
                    month,
                    employeeCount: filtered.length,
                    totalPayable: filteredTotal,
                    sections: sections.map((s) => ({
                      label: s.label,
                      count: s.members.length,
                      payable: s.payable,
                      members: s.members.map(({ employee }) => ({
                        fullName: employee.fullName,
                        payable: employee.payable,
                      })),
                    })),
                    note: notifyNote.trim() || undefined,
                  })
                  if (!res.ok) {
                    toast.error(res.error)
                    return
                  }
                  toast.success(`Đã gửi báo chi lương tới ${res.data.sent} nhóm Telegram`)
                  setNotifyOpen(false)
                  setNotifyNote('')
                })
              }
            >
              Gửi vào nhóm Telegram
            </Button>
          </div>
        </div>
      </FormDialog>
      {rows.length === 0 ? (
        <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Chưa có nhân viên để tính lương'} />
      ) : (
        <div role="table" className="overflow-x-auto rounded-2xl border border-border/80 bg-card text-sm">
          <div role="row" className={cn(GRID, 'hidden text-[13px] text-muted-foreground xl:grid')}>
            <div role="columnheader" aria-label="Thao tác" />
            <div role="columnheader">Nhân viên</div>
            {COLUMNS.map(([, label]) => (
              <div key={label} role="columnheader" className="text-right">
                {label}
              </div>
            ))}
            <div role="columnheader" className="text-right">
              Còn trả
            </div>
          </div>
          {sections.map((section) => (
            <div key={section.value} role="rowgroup" aria-label={section.label} className="xl:min-w-[1200px]">
              <div role="row" className="border-t border-border bg-muted px-4 py-2">
                <div role="cell" className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <DepartmentHeading group={section.value} label={section.label} count={section.members.length} />
                  {/* Đặt cạnh tên bộ phận để thấy ngay, không phải cuộn ngang. */}
                  <span className="text-[13px] text-muted-foreground">
                    Tổng chi{' '}
                    <strong className="font-semibold text-foreground tabular-nums">
                      {signedMoney(section.payable)} ₫
                    </strong>
                  </span>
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
                      <div className="flex items-center">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Xem trước ảnh lương ${employee.fullName}`}
                          title="Xem trước và xuất ảnh"
                          onClick={() => setImagePreview(employee)}
                        >
                          <ImageDown className="size-4" />
                        </Button>
                        {canEdit && !finalized ? (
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
                        )}
                      </div>
                    }
                  />
                </div>
              ))}
            </div>
          ))}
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
      {detail ? (
        <FormDialog
          open
          title={`${detail.employee.fullName} · tháng ${number}/${year}`}
          onOpenChange={(value) => {
            if (!value) {
              setOpen(null)
            }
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
          {forms}
        </FormDialog>
      ) : (
        forms
      )}
      {imagePreview && (
        <FormDialog
          open
          title="Xem trước phiếu lương"
          size="xl"
          onOpenChange={(value) => {
            if (!value) setImagePreview(null)
          }}
        >
          <PayslipPreview employee={imagePreview} month={month} />
        </FormDialog>
      )}
    </div>
  )
}
