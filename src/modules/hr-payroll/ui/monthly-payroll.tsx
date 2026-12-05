'use client'
import { useState } from 'react'
import { Eye, ImageDown } from 'lucide-react'
import { toast } from 'sonner'
import { DepartmentHeading } from '@/components/department-heading'
import { FormDialog } from '@/components/form-dialog'
import { EmptyState } from '@/components/list/empty-state'
import { useTableFilter } from '@/components/list/table-filter'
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
import type { EditableAdjustment } from '../domain/adjustment-edit'
import { payrollColumnOf, toPayrollColumns, type PayrollColumns } from '../domain/payroll-columns'
import type { FinalizedPayroll, PayrollDraft } from '../index'
import { AdjustmentDialog, type AdjustmentKind, type ViolationRule } from './adjustment-dialog'
import { PayrollRowDetail, signedMoney } from './payroll-row-detail'
import { PayrollSourceCell } from './payroll-source-cell'
import { createPayrollImage } from './export-payroll-image'

const COLUMNS = [
  ['work', 'Lương công'],
  ['allowance', 'Phụ cấp'],
  ['overtime', 'Tăng ca'],
  ['bonus', 'Thưởng'],
  ['adjustment', 'Điều chỉnh'],
  ['deduction', 'Trừ'],
  ['insurance', 'BHXH'],
  ['advance', 'Ứng'],
  ['reimbursement', 'Hoàn chi hộ'],
] as const
const GRID =
  'grid grid-cols-6 items-center gap-x-3 px-4 py-2.5 xl:min-w-[1300px] xl:grid-cols-[minmax(12rem,1.6fr)_repeat(10,minmax(0,1fr))_4rem]'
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
      <div role="cell" className="order-1 col-span-2 flex justify-end xl:order-none xl:col-span-1">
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
  const [imagePreview, setImagePreview] = useState<{ src: string; employeeId: string; fullName: string } | null>(null)
  const [adjustment, setAdjustment] = useState<{ kind?: AdjustmentKind; employeeId?: string } | null>(null)
  const [editing, setEditing] = useState<EditableAdjustment | null>(null)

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
  const rows = filtered.map((employee) => ({ employee, columns: toPayrollColumns(employee.lines) }))
  const filteredTotal = filtered.reduce((sum, employee) => sum + employee.payable, 0)
  const totals = toPayrollColumns(filtered.flatMap((employee) => employee.lines))
  const filteredMissing = filtered.flatMap((employee) =>
    employee.missing.map((reason) => `${employee.fullName}: ${reason}`),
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
      <PageHeader title="Bảng lương" />
      <SummaryStrip
        items={[
          { label: 'Còn phải trả', value: formatVND(filteredTotal), unit: '₫' },
          { label: 'Nhân viên', value: String(filtered.length), unit: 'người' },
          { label: 'Ứng lương', value: formatVND(Math.abs(totals.advance)), unit: '₫' },
          {
            label: 'Thiếu dữ liệu',
            value: String(filtered.reduce((sum, item) => sum + item.missing.length, 0)),
            unit: 'mục',
          },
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
        <MonthSwitcher month={month} basePath="/hr/payroll" />
        {controls}
      </div>
      {rows.length === 0 ? (
        <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Chưa có nhân viên để tính lương'} />
      ) : (
        <div role="table" className="overflow-x-auto rounded-2xl border border-border/80 bg-card text-sm">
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
            <div key={section.value} role="rowgroup" aria-label={section.label} className="xl:min-w-[1300px]">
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
                      <div className="flex items-center">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Xem trước ảnh lương ${employee.fullName}`}
                          title="Xem trước và xuất ảnh"
                          onClick={() => {
                            try {
                              setImagePreview({
                                src: createPayrollImage(employee, month),
                                employeeId: employee.employeeId,
                                fullName: employee.fullName,
                              })
                            } catch {
                              toast.error('Không thể xuất ảnh phiếu lương')
                            }
                          }}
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
            payable={filteredTotal}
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
          onOpenChange={(value) => {
            if (!value) setImagePreview(null)
          }}
        >
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tạo cục bộ từ canvas */}
            <img
              src={imagePreview.src}
              alt={`Phiếu lương ${imagePreview.fullName}`}
              className="w-full rounded-md border"
            />
            <a
              href={imagePreview.src}
              download={`phieu-luong-${month}-${imagePreview.employeeId}.png`}
              className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Tải ảnh PNG
            </a>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
