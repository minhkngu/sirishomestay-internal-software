'use client'
import { CardLabels } from '@/components/table-cards'
import { useState } from 'react'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { YearMonthAccordion } from '@/components/list/year-month-accordion'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateVN } from '@/domain/dates'
import { VIOLATION_PENALTY_LABELS } from '@/domain/hr-labels'
import { formatVND } from '@/domain/money'
import type { EmployeeOption } from '@/modules/hr'
import { deleteAdjustmentAction } from '../actions'
import { AdjustmentDialog, type ViolationRule } from './adjustment-dialog'

export type ViolationRow = {
  id: string
  employeeId: string
  day: string
  description: string
  amount: number
  /** Phạt theo mức của quy chuẩn; ngược lại là số tiền nhập khi ghi. */
  byRule: boolean
  /** Mức một lượt và số lượt; chỉ có khi phạt theo mức. */
  unit: number | null
  quantity: number
  note: string
  ruleId: string | null
}

export function ViolationList({
  month,
  year,
  collapsed,
  rows,
  employees,
  rules,
  canEdit,
  basePath = '/hr/violations',
}: {
  month: string
  /** Năm đang lọc khi thu gọn hết các tháng. */
  year?: number
  /** Đang thu gọn hết: chỉ hiện bộ lọc năm và các dòng tháng. */
  collapsed?: boolean
  rows: ViolationRow[]
  employees: EmployeeOption[]
  rules: ViolationRule[]
  canEdit: boolean
  /** Đường dẫn trang để chuyển tháng; trang cá nhân của nhân viên dùng đường dẫn riêng. */
  basePath?: string
}) {
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<ViolationRow | null>(null)
  const name = (id: string) => employees.find((employee) => employee.id === id)?.fullName ?? ''
  const { filtered, controls, active } = useTableFilter(rows, [
    { id: 'employee', label: 'Nhân viên', value: (row) => name(row.employeeId) },
    { id: 'date', label: 'Ngày', type: 'date', value: (row) => row.day },
    { id: 'description', label: 'Nội dung', value: (row) => row.description },
    { id: 'amount', label: 'Trừ lương', type: 'number', value: (row) => row.amount },
  ])
  const hasRules = rules.some((rule) => rule.active)
  return (
    <div className="space-y-4">
      <PageHeader
        title="Vi phạm"
        action={
          canEdit ? (
            <Button data-add disabled={employees.length === 0 || !hasRules} onClick={() => setAdding(true)}>
              Ghi vi phạm
            </Button>
          ) : undefined
        }
      />
      {canEdit && !hasRules && <p className="text-sm text-muted-foreground">Chưa có quy chuẩn vi phạm đang sử dụng.</p>}
      <YearMonthAccordion basePath={basePath} month={collapsed ? null : month} year={year}>
        <SummaryStrip
          items={[
            { label: 'Tổng trừ', value: formatVND(filtered.reduce((sum, r) => sum + r.amount, 0)), unit: '₫' },
            { label: 'Số lượt vi phạm', value: String(filtered.reduce((sum, r) => sum + r.quantity, 0)), unit: 'lượt' },
            { label: 'Nhân viên', value: String(new Set(filtered.map((r) => r.employeeId)).size), unit: 'người' },
          ]}
        />
        <div data-filters className="flex flex-wrap items-center gap-2">
          {controls}
        </div>
        {filtered.length === 0 ? (
          <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Không có vi phạm nào trong tháng'} />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <Table data-cards>
              <TableHeader>
                <TableRow>
                  {canEdit && (
                    <TableHead>
                      <span className="sr-only">Thao tác</span>
                    </TableHead>
                  )}
                  <TableHead>Ngày</TableHead>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead>Nội dung</TableHead>
                  <TableHead>Cách phạt</TableHead>
                  <TableHead className="text-right">Trừ lương</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {filtered.map((row) => (
                  <TableRow key={row.id}>
                    {canEdit && (
                      <TableCell data-m="tools">
                        <RowActions className="justify-start">
                          <RowEditButton label="Sửa vi phạm" onClick={() => setEditing(row)} />
                          <DeleteButton
                            label="Xoá vi phạm"
                            title="Xoá vi phạm này?"
                            description={`${name(row.employeeId)}, ngày ${formatDateVN(row.day)}, trừ ${formatVND(row.amount)} ₫.`}
                            action={() => deleteAdjustmentAction(row.id)}
                          />
                        </RowActions>
                      </TableCell>
                    )}
                    <TableCell data-m="foot">{formatDateVN(row.day)}</TableCell>
                    <TableCell data-m="title" className="font-medium">
                      {name(row.employeeId)}
                    </TableCell>
                    <TableCell data-m="line" className="whitespace-normal">
                      {row.description}
                    </TableCell>
                    <TableCell data-m="meta">
                      {VIOLATION_PENALTY_LABELS[row.byRule ? 'level' : 'actual']}
                      {row.unit !== null && (
                        <span className="block text-xs text-muted-foreground">Đơn giá {formatVND(row.unit)}</span>
                      )}
                    </TableCell>
                    <TableCell data-m="value" className="text-right font-semibold">
                      {formatVND(row.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <CardLabels />
          </div>
        )}
      </YearMonthAccordion>
      {editing && (
        <AdjustmentDialog
          month={month}
          kind="violation"
          editing={editing}
          employees={employees}
          rules={rules}
          onClose={() => setEditing(null)}
        />
      )}
      {adding && (
        <AdjustmentDialog
          month={month}
          kind="violation"
          employees={employees}
          rules={rules}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}
