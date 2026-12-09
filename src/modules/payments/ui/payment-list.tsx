'use client'

import Link from 'next/link'
import { useState } from 'react'
import { EmptyState } from '@/components/list/empty-state'
import { FilterChips } from '@/components/list/filter-chips'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { useTableFilter } from '@/components/list/table-filter'
import { CardLabels } from '@/components/table-cards'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useConfirm } from '@/components/use-confirm'
import { formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { PaymentRequestItem } from '../server/requests/service'
import { groupLabels, REQUEST_STATUSES, REQUEST_STATUS_LABELS, type RequestStatus } from '../domain/payment-request'
import { deletePaymentRequestAction } from '../actions'
import { DeletePaidDialog, EditDialog, PayDialog, ReturnDialog, useRequestAction } from './request-dialogs'
import { RequestPeek } from './request-peek'
import { hasRowActions, RequestRowActions } from './request-row-actions'
import { RequestStatusChip } from './status'

export function PaymentList({
  rows,
  status,
  canCreate,
}: {
  rows: PaymentRequestItem[]
  status: RequestStatus | 'all'
  canCreate: boolean
}) {
  const inTab = status === 'all' ? rows : rows.filter((r) => r.status === status)
  const { filtered, controls, active } = useTableFilter(inTab, [
    { id: 'kind', label: 'Loại', value: (r) => groupLabels(r.data.lines) },
    { id: 'payee', label: 'Người nhận', value: (r) => r.payee },
    { id: 'facility', label: 'Cơ sở', value: (r) => r.facilityName || 'Không theo cơ sở' },
    { id: 'creator', label: 'Người gửi', value: (r) => r.creatorName },
    { id: 'date', label: 'Ngày gửi', type: 'date', value: (r) => todayVN(r.createdAt) },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (r) => r.amount },
  ])
  // Cột thao tác chỉ có khi trong danh sách có phiếu làm gì được.
  const hasActions = filtered.some(hasRowActions)
  const [dialog, setDialog] = useState<{ kind: 'pay' | 'return' | 'edit' | 'deletePaid'; id: string } | null>(null)
  const targetOf = (kind: 'pay' | 'return' | 'edit' | 'deletePaid') =>
    (dialog?.kind === kind && rows.find((r) => r.id === dialog.id)) || null
  const close = () => setDialog(null)
  const { run } = useRequestAction()
  const { ask, dialog: confirmDialog } = useConfirm()
  const remove = (r: PaymentRequestItem) =>
    r.status === 'paid'
      ? setDialog({ kind: 'deletePaid', id: r.id })
      : ask({
          title: 'Xoá phiếu này?',
          description: `${r.code}, ${formatVND(r.amount)} ₫. Chứng từ đính kèm cũng bị xoá.`,
          onConfirm: () => run(() => deletePaymentRequestAction(r.id), 'Đã xoá phiếu', undefined, true),
        })
  const sum = (s: RequestStatus) => rows.filter((r) => r.status === s).reduce((total, r) => total + r.amount, 0)
  return (
    <div className="space-y-4">
      <PageHeader
        title="Thanh toán"
        action={
          canCreate ? (
            <Button nativeButton={false} render={<Link href="/payments/new" />}>
              Lập phiếu
            </Button>
          ) : undefined
        }
      />
      <SummaryStrip
        items={[
          { label: 'Chờ duyệt', value: formatVND(sum('pending')), unit: '₫' },
          { label: 'Chờ chi', value: formatVND(sum('approved')), unit: '₫' },
          { label: 'Cần xem lại', value: String(rows.filter((r) => r.status === 'returned').length), unit: 'phiếu' },
        ]}
      />
      <FilterChips
        items={(['all', ...REQUEST_STATUSES] as const).map((s) => ({
          label: s === 'all' ? 'Tất cả' : REQUEST_STATUS_LABELS[s],
          count: s === 'all' ? rows.length : rows.filter((r) => r.status === s).length,
          href: s === 'all' ? '/payments?status=all' : `/payments?status=${s}`,
          active: s === status,
        }))}
      />
      <div data-filters className="flex flex-wrap items-center gap-2">
        {controls}
      </div>
      {filtered.length === 0 ? (
        <EmptyState title={active ? 'Không có kết quả phù hợp bộ lọc' : 'Chưa có phiếu nào ở mục này'} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
          <Table data-cards className="lg:[&_td]:px-2 lg:[&_th]:px-2">
            <TableHeader>
              <TableRow>
                {hasActions && <TableHead aria-label="Thao tác" />}
                <TableHead>Mã</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Người nhận</TableHead>
                <TableHead>Người gửi</TableHead>
                <TableHead>Ngày gửi</TableHead>
                <TableHead className="text-right">Số tiền</TableHead>
                <TableHead>Trạng thái</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums">
              {filtered.map((r) => (
                <TableRow key={r.id}>
                  {hasActions && (
                    // Trên điện thoại dòng thành thẻ, nút xuống cuối thẻ.
                    <TableCell className="max-lg:order-last">
                      <RequestRowActions
                        request={r}
                        onPay={() => setDialog({ kind: 'pay', id: r.id })}
                        onReturn={() => setDialog({ kind: 'return', id: r.id })}
                        onEdit={() => setDialog({ kind: 'edit', id: r.id })}
                        onDelete={() => remove(r)}
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <Link
                      href={`/payments/${r.id}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {r.code}
                    </Link>
                  </TableCell>
                  <TableCell className="min-w-24 whitespace-normal">
                    <RequestPeek request={r} />
                  </TableCell>
                  <TableCell>{r.payee}</TableCell>
                  <TableCell>{r.creatorName}</TableCell>
                  <TableCell>{formatDateVN(todayVN(r.createdAt))}</TableCell>
                  <TableCell className="text-right font-semibold">{formatVND(r.amount)}</TableCell>
                  <TableCell>
                    <RequestStatusChip status={r.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <CardLabels />
        </div>
      )}
      <PayDialog target={targetOf('pay')} onClose={close} />
      <ReturnDialog target={targetOf('return')} onClose={close} />
      <EditDialog target={targetOf('edit')} onClose={close} />
      <DeletePaidDialog target={targetOf('deletePaid')} onClose={close} />
      {confirmDialog}
    </div>
  )
}
