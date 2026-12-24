'use client'
import { CardLabels } from '@/components/table-cards'
import { useState, useTransition, useEffect } from 'react'
import { toast } from 'sonner'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { YearMonthAccordion } from '@/components/list/year-month-accordion'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { DeleteButton } from '@/components/delete-button'
import { RowActions, RowEditButton, RowMoreMenu, RowPrimaryButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import type { EmployeeOption } from '@/modules/hr'
import { AttachmentPhotos } from '@/modules/platform/ui'
import { StatusChip, type StatusTone } from '@/components/status-chip'
import { advanceStatusLabel } from '../domain/advance-status'
import { cancelSalaryAdvanceRequestAction, deleteSalaryAdvanceAction, setSalaryAdvanceStatusAction } from '../actions'
import { AdvanceRequestDialog } from './advance-request-dialog'
import { AdjustmentDialog } from './adjustment-dialog'
import { PayAdvanceDialog, type PayAdvanceAction } from './pay-advance-dialog'

type AdvanceRow = {
  id: string
  employeeId: string
  paidOn: string
  amount: number
  method: string
  /** requested (chờ duyệt), pending (chờ chi), paid (đã chi), rejected hoặc cancelled. */
  status: string
  receipts: { id: string; name: string }[]
  /** Yêu cầu do nhân viên gửi: lý do ứng và lý do bị từ chối. */
  reason?: string
  rejectReason?: string
}

/** Khoản ứng thật (nhân sự ghi hoặc đã duyệt); yêu cầu chưa duyệt, bị từ chối, đã rút chỉ người duyệt xử lý được. */
const isReal = (status: string) => status === 'pending' || status === 'paid'
const STATUS_TONE: Record<string, StatusTone> = {
  paid: 'ok',
  pending: 'warn',
  requested: 'warn',
  rejected: 'danger',
  cancelled: 'muted',
}

export function AdvanceList({
  month,
  year,
  collapsed,
  rows,
  employees,
  canEdit,
  basePath = '/hr/advances',
  focusId,
  canRequest = false,
  payAction,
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
  /** Khoản được mở từ trang Duyệt: cuộn tới và làm nổi dòng. */
  focusId?: string
  /** Trang cá nhân: nhân viên được gửi yêu cầu ứng và rút yêu cầu còn chờ duyệt. */
  canRequest?: boolean
  /** Chi khoản ứng (có thể trừ Quỹ kế toán); trang quản lý truyền vào từ module approvals. */
  payAction?: PayAdvanceAction
}) {
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    if (focusId) document.getElementById(`advance-${focusId}`)?.scrollIntoView({ block: 'center' })
  }, [focusId])
  const [editingId, setEditingId] = useState<string | null>(null)
  // Khoản đang chi qua hộp thoại Chi.
  const [payingId, setPayingId] = useState<string | null>(null)
  const [changing, startChange] = useTransition()
  // Lấy theo id để ảnh vừa thêm, xoá hiện ngay trong form sửa.
  const editing = rows.find((row) => row.id === editingId)
  const name = (id: string) => employees.find((employee) => employee.id === id)?.fullName ?? ''
  const { filtered, controls, active } = useTableFilter(rows, [
    { id: 'employee', label: 'Nhân viên', value: (row) => name(row.employeeId) },
    { id: 'date', label: 'Ngày ứng', type: 'date', value: (row) => row.paidOn },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (row) => row.amount },
    { id: 'method', label: 'Hình thức chi', value: (row) => PAYMENT_METHOD_DISPLAY_LABELS[row.method] },
    { id: 'status', label: 'Trạng thái', value: (row) => advanceStatusLabel(row.status) },
  ])
  // Chỉ có một nhân viên (trang "của tôi"): không cần lọc theo người.
  const single = employees.length <= 1
  const total = filtered.reduce((sum, r) => sum + r.amount, 0)
  const pendingRows = filtered.filter((row) => row.status === 'pending')
  const paying = rows.find((row) => row.id === payingId)
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ứng lương"
        action={
          canRequest ? (
            <AdvanceRequestDialog />
          ) : canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button data-add disabled={employees.length === 0} onClick={() => setAdding(true)}>
                Ghi ứng lương
              </Button>
            </div>
          ) : undefined
        }
      />
      <YearMonthAccordion basePath={basePath} month={collapsed ? null : month} year={year}>
        <SummaryStrip
          items={[
            { label: 'Ứng trong tháng', value: formatVND(total), unit: '₫' },
            ...(single
              ? []
              : [
                  { label: 'Nhân viên', value: String(new Set(filtered.map((r) => r.employeeId)).size), unit: 'người' },
                ]),
            { label: 'Số khoản', value: String(filtered.length), unit: 'khoản' },
            { label: 'Chờ chi', value: String(pendingRows.length), unit: 'khoản' },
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
                  {(canEdit || canRequest) && (
                    <TableHead>
                      <span className="sr-only">Thao tác</span>
                    </TableHead>
                  )}
                  <TableHead>Ngày ứng</TableHead>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead className="text-right">Số tiền</TableHead>
                  <TableHead>Hình thức chi</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Biên nhận</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {filtered.map((row) => (
                  <TableRow
                    key={row.id}
                    id={`advance-${row.id}`}
                    className={row.id === focusId ? 'bg-primary/5 ring-2 ring-primary/40 ring-inset' : undefined}
                  >
                    {canRequest && (
                      <TableCell data-m="tools">
                        {row.status === 'requested' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={changing}
                            onClick={() =>
                              startChange(async () => {
                                const res = await cancelSalaryAdvanceRequestAction(row.id)
                                if (!res.ok) return void toast.error(res.error)
                                toast.success('Đã rút yêu cầu')
                              })
                            }
                          >
                            Rút
                          </Button>
                        )}
                      </TableCell>
                    )}
                    {canEdit && (
                      <TableCell data-m="tools">
                        {isReal(row.status) && (
                          <RowActions className="justify-start" share={false}>
                            {/* Cùng một khung cho mọi dòng (chỗ nút Đã chi, ⋯, Sửa, Xoá) để biểu tượng không lệch cột. */}
                            {row.status === 'pending' ? (
                              <RowPrimaryButton onClick={() => setPayingId(row.id)}>Đã chi</RowPrimaryButton>
                            ) : (
                              <span aria-hidden className="hidden w-15 shrink-0 md:block" />
                            )}
                            <RowMoreMenu
                              items={
                                row.status === 'pending'
                                  ? []
                                  : [
                                      {
                                        key: 'pending',
                                        label: 'Chuyển về chờ chi',
                                        onSelect: () =>
                                          startChange(async () => {
                                            const res = await setSalaryAdvanceStatusAction({
                                              id: row.id,
                                              status: 'pending',
                                            })
                                            if (!res.ok) toast.error(res.error)
                                          }),
                                        disabled: changing,
                                      },
                                    ]
                              }
                            />
                            <RowEditButton label="Sửa khoản ứng" onClick={() => setEditingId(row.id)} />
                            <DeleteButton
                              label="Xoá khoản ứng"
                              title="Xoá khoản ứng này?"
                              description={`${name(row.employeeId)}, ngày ${formatDateVN(row.paidOn)}, ${formatVND(row.amount)} ₫. Ảnh biên nhận cũng bị xoá.`}
                              action={() => deleteSalaryAdvanceAction(row.id)}
                            />
                          </RowActions>
                        )}
                      </TableCell>
                    )}
                    <TableCell data-m="meta">{formatDateVN(row.paidOn)}</TableCell>
                    <TableCell data-m="title" className="font-medium">
                      {name(row.employeeId)}
                    </TableCell>
                    <TableCell data-m="value" className="text-right font-semibold">
                      {formatVND(row.amount)}
                    </TableCell>
                    <TableCell data-m="meta">{PAYMENT_METHOD_DISPLAY_LABELS[row.method]}</TableCell>
                    <TableCell data-m="foot">
                      <StatusChip tone={STATUS_TONE[row.status] ?? 'warn'}>{advanceStatusLabel(row.status)}</StatusChip>
                      {row.reason && row.status === 'requested' && (
                        <span className="block text-xs text-muted-foreground">{row.reason}</span>
                      )}
                      {row.rejectReason && row.status === 'rejected' && (
                        <span className="block text-xs text-destructive">Lý do: {row.rejectReason}</span>
                      )}
                    </TableCell>
                    <TableCell data-m="foot">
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
      {paying && payAction && (
        <PayAdvanceDialog
          advance={{
            id: paying.id,
            name: name(paying.employeeId),
            amount: paying.amount,
            method: paying.method,
            receiptCount: paying.receipts.length,
          }}
          payAction={payAction}
          onClose={() => setPayingId(null)}
        />
      )}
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
