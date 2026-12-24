'use client'

import Link from 'next/link'
import { useState } from 'react'
import { RowActions, RowPrimaryButton } from '@/components/row-actions'
import { CardLabels } from '@/components/table-cards'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import { PayAdvanceDialog, type PayableAdvance, type PayAdvanceAction } from './pay-advance-dialog'

/** Khoản ứng lương chờ chi, hiện ở trang Đề nghị chi: cùng khoản và cùng hộp Chi với Bảng ứng lương. */
export function PayableAdvances({
  rows,
  payAction,
  sheetHref,
}: {
  rows: (PayableAdvance & { paidOn: string })[]
  payAction: PayAdvanceAction
  /** Liên kết sang Bảng ứng lương; chỉ có khi người xem mở được trang đó. */
  sheetHref?: string
}) {
  const [payingId, setPayingId] = useState<string | null>(null)
  if (!rows.length) return null
  const paying = rows.find((row) => row.id === payingId)
  const total = rows.reduce((sum, row) => sum + row.amount, 0)
  return (
    <section className="space-y-2" aria-labelledby="payable-advances">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="payable-advances" className="text-sm font-semibold">
          Ứng lương chờ chi ({rows.length}) · <span className="tabular-nums">{formatVND(total)} ₫</span>
        </h2>
        {sheetHref && (
          <Link
            prefetch={false}
            href={sheetHref}
            className="text-[13px] font-medium text-primary underline-offset-2 hover:underline"
          >
            Xem bảng ứng lương
          </Link>
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
        <Table data-cards className="lg:[&_td]:px-2 lg:[&_th]:px-2">
          <TableHeader>
            <TableRow>
              <TableHead>Nhân viên</TableHead>
              <TableHead>Ngày ứng</TableHead>
              <TableHead>Hình thức chi</TableHead>
              <TableHead className="text-right">Số tiền</TableHead>
              <TableHead aria-label="Thao tác" />
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {rows.map((row) => (
              <TableRow key={row.id} data-record-id={row.id}>
                <TableCell data-m="title" className="font-medium">
                  {row.name}
                </TableCell>
                <TableCell data-m="meta">{formatDateVN(row.paidOn)}</TableCell>
                <TableCell data-m="meta">{PAYMENT_METHOD_DISPLAY_LABELS[row.method]}</TableCell>
                <TableCell data-m="value" className="text-right font-semibold">
                  {formatVND(row.amount)}
                </TableCell>
                <TableCell data-m="tools">
                  <RowActions share={false}>
                    <RowPrimaryButton onClick={() => setPayingId(row.id)}>Đã chi</RowPrimaryButton>
                  </RowActions>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <CardLabels />
      </div>
      {paying && <PayAdvanceDialog advance={paying} payAction={payAction} onClose={() => setPayingId(null)} />}
    </section>
  )
}
