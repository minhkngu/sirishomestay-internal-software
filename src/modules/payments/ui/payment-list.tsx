'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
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
import { PAYMENT_METHOD_LABELS } from '@/domain/payment-labels'
import type { PaymentRequestItem } from '../server/requests/service'
import { StatusChip } from '@/components/status-chip'
import { groupLabels, INTERNAL_TAG } from '../domain/payment-request'
import { deletePaymentRequestAction } from '../actions'
import { DeletePaidDialog, EditDialog, PayDialog, ReturnDialog, useRequestAction } from './request-dialogs'
import { RequestPeek } from './request-peek'
import { RequestRowActions } from './request-row-actions'

const PAID_METHOD_LABELS = {
  transfer: PAYMENT_METHOD_LABELS.transfer,
  cash: PAYMENT_METHOD_LABELS.cash,
  mixed: 'Hỗn hợp',
}

export type PaymentTab = 'approved' | 'paid'

/** Phiếu chưa duyệt không nằm ở trang này; mỗi mục là số phiếu người xem thấy ở trang Duyệt kèm đường sang đó. */
export type UnapprovedLink = { label: string; count: number; href: string }

export function PaymentList({
  rows,
  tab,
  advances,
  advancesDue,
  advancesPaidCount = 0,
  unapproved,
  direct,
}: {
  rows: PaymentRequestItem[]
  tab: PaymentTab
  /** Mục "Ứng lương chờ chi" do trang dựng từ module lương. */
  advances?: ReactNode
  advancesDue: { count: number; total: number }
  /** Số khoản ứng đã chi đang hiện ở mục "Đã chi". */
  advancesPaidCount?: number
  unapproved: UnapprovedLink[]
  /** Có quyền Lập phiếu không cần duyệt. */
  direct: boolean
}) {
  const inTab = rows.filter((r) => r.status === tab)
  const { filtered, controls, active, apply } = useTableFilter(inTab, [
    { id: 'kind', label: 'Loại', value: (r) => groupLabels(r.data.lines) },
    { id: 'payee', label: 'Người nhận', value: (r) => r.payee },
    { id: 'facility', label: 'Cơ sở', value: (r) => r.facilityName || 'Không theo cơ sở' },
    { id: 'creator', label: 'Người gửi', value: (r) => r.creatorName },
    { id: 'date', label: 'Ngày gửi', type: 'date', value: (r) => todayVN(r.createdAt) },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (r) => r.amount },
    { id: 'paidAt', label: 'Ngày ghi nhận chi', type: 'date', value: (r) => (r.paidAt ? todayVN(r.paidAt) : '') },
    { id: 'method', label: 'Hình thức chi', value: (r) => (r.payMethod ? PAID_METHOD_LABELS[r.payMethod] : '') },
  ])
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
          description: `${r.code}, ${formatVND(r.amount)} ₫. Chứng từ đính kèm cũng bị xoá, phiếu mất khỏi cả trang Duyệt.`,
          onConfirm: () => run(() => deletePaymentRequestAction(r.id), 'Đã xoá phiếu', undefined, true),
        })
  const sumOf = (list: PaymentRequestItem[]) => list.reduce((total, r) => total + r.amount, 0)
  const approved = rows.filter((r) => r.status === 'approved')
  // Chỉ có ứng lương chờ chi thì không cần thêm khung "không có phiếu".
  const onlyAdvances = !active && inTab.length === 0 && (tab === 'approved' ? advancesDue.count : advancesPaidCount) > 0
  return (
    <div className="space-y-4">
      <PageHeader
        title="Đề nghị chi"
        action={
          <Button data-add nativeButton={false} render={<Link prefetch={false} href="/payments/new" />}>
            Lập phiếu
          </Button>
        }
      />
      <p className="-mt-2 text-sm text-muted-foreground max-md:hidden">
        Các khoản đã duyệt cần chi và đã chi. Chi tiền mặt ở phiếu tự trừ vào Quỹ kế toán.
      </p>
      <SummaryStrip
        items={[
          { label: 'Chờ chi', value: formatVND(sumOf(approved) + advancesDue.total), unit: '₫' },
          {
            // Cùng tập dòng được thấy và cùng bộ lọc với danh sách.
            label: 'Đã chi',
            value: formatVND(sumOf(apply(rows).filter((r) => r.status === 'paid'))),
            unit: '₫',
          },
        ]}
      />
      {(!direct || unapproved.length > 0) && (
        <div className="space-y-1.5 rounded-xl border border-border/80 bg-card px-3 py-2 text-[13px]">
          {!direct && (
            // Quy định cho nhân viên, luôn hiện để khỏi tìm nút sửa ở trang này.
            <ul className="list-disc space-y-0.5 pl-4">
              <li>Ai cũng lập được phiếu; phiếu chờ ở trang Duyệt, được duyệt mới hiện ở đây để chi.</li>
              <li>Trang này không sửa phiếu. Cần sửa thì mở phiếu ở trang Duyệt, trước khi được duyệt.</li>
              <li>Phiếu đã duyệt mà sai thì xoá rồi lập lại. Chưa chi thì bạn xoá được phiếu mình gửi.</li>
            </ul>
          )}
          {unapproved.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-muted-foreground">Đang ở trang Duyệt:</span>
              {unapproved.map((u) => (
                <Link
                  prefetch={false}
                  key={u.href}
                  href={u.href}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  {u.count} {u.label}
                </Link>
              ))}
            </p>
          )}
        </div>
      )}
      <FilterChips
        items={[
          {
            label: 'Chờ chi',
            count: approved.length + advancesDue.count,
            href: '/payments',
            active: tab === 'approved',
          },
          {
            label: 'Đã chi',
            count: rows.filter((r) => r.status === 'paid').length,
            href: '/payments?status=paid',
            active: tab === 'paid',
          },
        ]}
      />
      <div data-filters className="flex flex-wrap items-center gap-2">
        {controls}
      </div>
      {tab === 'approved' && filtered.length > 0 && (
        <h2 className="text-sm font-semibold">
          Phiếu chờ chi ({filtered.length}) · <span className="tabular-nums">{formatVND(sumOf(filtered))} ₫</span>
        </h2>
      )}
      {onlyAdvances ? null : filtered.length === 0 ? (
        <EmptyState
          title={
            active
              ? 'Không có kết quả phù hợp bộ lọc'
              : tab === 'paid'
                ? 'Chưa chi phiếu nào'
                : 'Không có phiếu chờ chi'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
          <Table data-cards className="lg:[&_td]:px-2 lg:[&_th]:px-2">
            <TableHeader>
              <TableRow>
                <TableHead>Mã</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Người nhận</TableHead>
                <TableHead>Người gửi</TableHead>
                <TableHead>Ngày gửi</TableHead>
                <TableHead className="text-right">Số tiền</TableHead>
                <TableHead aria-label="Thao tác" />
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums">
              {filtered.map((r) => (
                <TableRow key={r.id}>
                  <TableCell data-m="title">
                    <Link
                      prefetch={false}
                      href={`/payments/${r.id}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {r.code}
                    </Link>
                    {r.data.internal && (
                      <StatusChip tone="plain" className="ml-1.5">
                        {INTERNAL_TAG}
                      </StatusChip>
                    )}
                  </TableCell>
                  <TableCell data-m="meta" className="min-w-24 whitespace-normal">
                    <RequestPeek request={r} />
                  </TableCell>
                  <TableCell data-m="line">{r.payee}</TableCell>
                  <TableCell data-m="meta">{r.creatorName}</TableCell>
                  <TableCell data-m="foot">{formatDateVN(todayVN(r.createdAt))}</TableCell>
                  <TableCell data-m="value" className="text-right font-semibold">
                    {formatVND(r.amount)}
                    <span className="lg:hidden"> ₫</span>
                  </TableCell>
                  <TableCell data-m="tools">
                    <RequestRowActions
                      request={r}
                      onPay={() => setDialog({ kind: 'pay', id: r.id })}
                      onReturn={() => setDialog({ kind: 'return', id: r.id })}
                      onEdit={() => setDialog({ kind: 'edit', id: r.id })}
                      onDelete={() => remove(r)}
                    />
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
      {advances}
      {confirmDialog}
    </div>
  )
}
