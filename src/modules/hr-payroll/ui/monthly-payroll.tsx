'use client'
import Link from 'next/link'
import { useState, useTransition, type CSSProperties } from 'react'
import { EyeIcon as Eye, ImageIcon as ImageDown, PaperPlaneTiltIcon as Send } from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { DepartmentHeading } from '@/components/department-heading'
import { FormDialog } from '@/components/form-dialog'
import { EmptyState } from '@/components/list/empty-state'
import { useTableFilter } from '@/components/list/table-filter'
import { SummaryStrip } from '@/components/list/summary-strip'
import { RowEditButton } from '@/components/row-actions'
import { useTelegramEnabledEvents } from '@/components/telegram/use-telegram-enabled-events'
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
import { groupMissing } from '../domain/payroll-missing'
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
/** Bảng đủ rộng thì mỗi người một dòng; hẹp thì tên và còn trả ở trên, chỉ liệt kê khoản có phát sinh. */
const GRID =
  'flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 @[44rem]:grid @[44rem]:grid-cols-[var(--cols)] @[44rem]:gap-x-2'
const AMOUNT = 'tabular-nums @[44rem]:text-right'

type Column = (typeof COLUMNS)[number]

const columnTemplate = (count: number) =>
  ({ '--cols': `minmax(5.5rem,1.3fr) repeat(${count},minmax(4.25rem,1fr)) 5.5rem 4rem` }) as CSSProperties

function Row({
  name,
  shown,
  columns,
  filled,
  payable,
  payableHref,
  action,
  renderValue,
}: {
  name: React.ReactNode
  shown: readonly Column[]
  columns: ReturnType<typeof toPayrollColumns>
  /** Cột có khoản chi tiết, kể cả khi cộng lại bằng 0 (còn phải bấm xem được). */
  filled: Set<keyof PayrollColumns>
  payable: number
  /** Trang các lần thực trả của người này trong kỳ. */
  payableHref: string
  action: React.ReactNode
  renderValue: (column: keyof PayrollColumns, label: string, text: string) => React.ReactNode
}) {
  return (
    <div role="row" className={GRID} style={columnTemplate(shown.length)}>
      <div role="cell" className="order-1 min-w-0 flex-1 font-medium @[44rem]:order-none @[44rem]:truncate">
        {name}
      </div>
      {shown.map(([key, label]) => {
        const empty = columns[key] === 0 && !filled.has(key)
        return (
          <div
            key={key}
            role="cell"
            className={cn(
              AMOUNT,
              'order-5 text-xs @[44rem]:order-none @[44rem]:text-[13px]',
              // Màn hẹp không liệt kê khoản trống; bảng rộng vẫn giữ ô để thẳng cột.
              empty && 'hidden @[44rem]:block',
            )}
          >
            <span className="mr-1 text-muted-foreground @[44rem]:hidden">{label}</span>
            {empty ? (
              <span className="text-muted-foreground/60">—</span>
            ) : (
              renderValue(key, label, signedMoney(columns[key]))
            )}
          </div>
        )
      })}
      <div role="cell" className={cn(AMOUNT, 'order-2 font-semibold @[44rem]:order-none')}>
        <Link prefetch={false} href={payableHref} title="Xem các lần thực trả" className="hover:underline">
          {signedMoney(payable)}
        </Link>
      </div>
      <div role="cell" className="order-3 flex justify-end @[44rem]:order-none">
        {action}
      </div>
      <div aria-hidden className="order-4 basis-full @[44rem]:hidden" />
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
  const rows = filtered.map((employee) => ({
    employee,
    columns: toPayrollColumns(employee.lines),
    filled: new Set(employee.lines.flatMap((line) => payrollColumnOf(line.kind) ?? [])),
  }))
  // Cột không ai phát sinh (thường là tăng ca, điều chỉnh) thì bỏ để bảng đỡ rối.
  const shown = COLUMNS.filter(([key]) => rows.some((row) => row.filled.has(key) || row.columns[key] !== 0))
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
        <div className="rounded-2xl border border-destructive/50 p-3 text-sm">
          <strong>Cần bổ sung dữ liệu</strong>
          {/* Không dùng divide-y: danh sách kiểu đó bị tự gắn nút "⋯" vào từng dòng. */}
          <ul className="mt-2">
            {filtered
              .filter((employee) => employee.missing.length > 0)
              .map((employee) => (
                <li
                  key={employee.employeeId}
                  className="gap-3 border-t border-border/60 py-1.5 sm:grid sm:grid-cols-[10rem_minmax(0,1fr)]"
                >
                  <span className="font-medium">{employee.fullName}</span>
                  <ul>
                    {groupMissing(employee.missing).map((group) => (
                      <li key={group.label}>
                        {group.label}
                        {group.count > 0 && (
                          <span className="text-muted-foreground tabular-nums">
                            {' '}
                            · {group.count} ngày: {group.days}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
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
        <div role="table" className="@container overflow-x-auto rounded-2xl border border-border/80 bg-card text-sm">
          <div
            role="row"
            className={cn(GRID, 'hidden text-xs text-muted-foreground @[44rem]:grid')}
            style={columnTemplate(shown.length)}
          >
            <div role="columnheader">Nhân viên</div>
            {shown.map(([, label]) => (
              <div key={label} role="columnheader" className="text-right">
                {label}
              </div>
            ))}
            <div role="columnheader" className="text-right">
              Còn trả
            </div>
            <div role="columnheader" aria-label="Thao tác" />
          </div>
          {sections.map((section) => (
            <div key={section.value} role="rowgroup" aria-label={section.label}>
              <div role="row" className="border-t border-border bg-muted px-3 py-2">
                <div role="cell" className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <DepartmentHeading group={section.value} label={section.label} count={section.members.length} />
                  <span className="text-[13px] text-muted-foreground">
                    Tổng chi{' '}
                    <strong className="font-semibold text-foreground tabular-nums">
                      {signedMoney(section.payable)} ₫
                    </strong>
                  </span>
                </div>
              </div>
              {section.members.map(({ employee, columns, filled }) => (
                <div key={employee.employeeId} role="rowgroup" className="border-t border-border/60">
                  <Row
                    shown={shown}
                    columns={columns}
                    filled={filled}
                    payable={employee.payable}
                    payableHref={`/hr/payments?month=${month}&employee=${employee.employeeId}`}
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
