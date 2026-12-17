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
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import type { EmployeeOption } from '@/modules/hr'
import { AttachmentPhotos } from '@/modules/platform/ui'
import { deleteSalaryAdvanceAction } from '../actions'
import { AdjustmentDialog } from './adjustment-dialog'

type AdvanceRow = {
  id: string
  employeeId: string
  paidOn: string
  amount: number
  method: string
  receipts: { id: string; name: string }[]
}

export function AdvanceList({
  month,
  year,
  collapsed,
  rows,
  employees,
  canEdit,
  basePath = '/hr/advances',
}: {
  month: string
  /** Năm đang lọc khi thu gọn hết các tháng. */
  year?: number
  /** Đang thu gọn hết: chỉ hiện bộ lọc năm và các dòng tháng. */
  collapsed?: boolean
  rows: AdvanceRow[]
  employees: EmployeeOption[]
  canEdit: boolean
  /** Đường dẫn trang để chuyển tháng; trang cá nhân của nhân viên dùng đường dẫn riêng. */
  basePath?: string
}) {
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  // Lấy theo id để ảnh vừa thêm, xoá hiện ngay trong form sửa.
  const editing = rows.find((row) => row.id === editingId)
  const name = (id: string) => employees.find((employee) => employee.id === id)?.fullName ?? ''
  const { filtered, controls, active } = useTableFilter(rows, [
    { id: 'employee', label: 'Nhân viên', value: (row) => name(row.employeeId) },
    { id: 'date', label: 'Ngày ứng', type: 'date', value: (row) => row.paidOn },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (row) => row.amount },
    { id: 'method', label: 'Hình thức chi', value: (row) => PAYMENT_METHOD_DISPLAY_LABELS[row.method] },
  ])
  // Chỉ có một nhân viên (trang "của tôi"): không cần lọc theo người.
  const single = employees.length <= 1
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ứng lương"
        action={
          canEdit ? (
            <Button data-add disabled={employees.length === 0} onClick={() => setAdding(true)}>
              Ghi ứng lương
            </Button>
          ) : undefined
        }
      />
      <YearMonthAccordion basePath={basePath} month={collapsed ? null : month} year={year}>
        <SummaryStrip
          items={[
            { label: 'Ứng trong tháng', value: formatVND(filtered.reduce((sum, r) => sum + r.amount, 0)), unit: '₫' },
            ...(single
              ? []
              : [
                  { label: 'Nhân viên', value: String(new Set(filtered.map((r) => r.employeeId)).size), unit: 'người' },
                ]),
            { label: 'Số khoản', value: String(filtered.length), unit: 'khoản' },
          ]}
        />
        {!single && (
          <div data-filters className="flex flex-wrap items-center gap-2">
            {controls}
          </div>
        )}
        {filtered.length === 0 ? (
          <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Chưa có khoản ứng nào trong tháng'} />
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
                  <TableHead>Ngày ứng</TableHead>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead className="text-right">Số tiền</TableHead>
                  <TableHead>Hình thức chi</TableHead>
                  <TableHead>Biên nhận</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {filtered.map((row) => (
                  <TableRow key={row.id}>
                    {canEdit && (
                      <TableCell>
                        <RowActions className="justify-start">
                          <RowEditButton label="Sửa khoản ứng" onClick={() => setEditingId(row.id)} />
                          <DeleteButton
                            label="Xoá khoản ứng"
                            title="Xoá khoản ứng này?"
                            description={`${name(row.employeeId)}, ngày ${formatDateVN(row.paidOn)}, ${formatVND(row.amount)} ₫. Ảnh biên nhận cũng bị xoá.`}
                            action={() => deleteSalaryAdvanceAction(row.id)}
                          />
                        </RowActions>
                      </TableCell>
                    )}
                    <TableCell>{formatDateVN(row.paidOn)}</TableCell>
                    <TableCell className="font-medium">{name(row.employeeId)}</TableCell>
                    <TableCell className="text-right font-semibold">{formatVND(row.amount)}</TableCell>
                    <TableCell>{PAYMENT_METHOD_DISPLAY_LABELS[row.method]}</TableCell>
                    <TableCell>
                      {row.receipts.length > 0 ? <AttachmentPhotos photos={row.receipts} readOnly compact /> : '—'}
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
          kind="advance"
          editing={{
            id: editing.id,
            employeeId: editing.employeeId,
            day: editing.paidOn,
            amount: editing.amount,
            note: '',
            method: editing.method,
          }}
          receipts={editing.receipts}
          employees={employees}
          rules={[]}
          onClose={() => setEditingId(null)}
        />
      )}
      {adding && (
        <AdjustmentDialog
          month={month}
          kind="advance"
          employees={employees}
          rules={[]}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}
