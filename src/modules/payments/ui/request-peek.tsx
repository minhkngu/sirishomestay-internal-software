'use client'

import { Fragment, useState } from 'react'
import Link from 'next/link'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatVND } from '@/domain/money'
import { groupLabels, isLump, sourceHref, surchargeText, type LineType } from '../domain/payment-request'
import { getPaymentLineDetailsAction } from '../server/requests/actions'
import type { PaymentRequestItem } from '../server/requests/service'
import type { SourceDetail } from '../server/requests/source-details'

const OPEN_LABELS: Partial<Record<LineType, string>> = {
  incident: 'Mở sự cố',
  maintenance: 'Mở bảo trì định kỳ',
  purchase: 'Mở mua hàng',
  advance: 'Mở quỹ tiền mặt',
}

function Rows({ rows }: { rows: SourceDetail[] }) {
  return (
    <dl className="grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1">
      {rows.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words whitespace-pre-line">{value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/** Cột Loại ở danh sách: bấm vào thấy mọi khoản trong phiếu kèm đủ chi tiết của khoản gốc. */
export function RequestPeek({ request }: { request: PaymentRequestItem }) {
  // Nhớ chi tiết theo đúng nội dung phiếu: mở lại không gọi server, phiếu đổi thì tải lại.
  const [loaded, setLoaded] = useState<{ of: unknown; details: SourceDetail[][] } | null>(null)
  const details = loaded?.of === request.data ? loaded.details : null
  const [error, setError] = useState('')
  const { lines } = request.data
  const lump = isLump(request.data)
  const footer = [
    ['Ghi chú', request.note],
    ['Lý do trả lại', request.status === 'returned' ? request.returnReason : ''],
  ].filter(([, value]) => value) as SourceDetail[]

  async function load() {
    if (details) return
    setError('')
    const result = await getPaymentLineDetailsAction(request.id)
    if (result.ok) setLoaded({ of: request.data, details: result.data })
    else setError(result.error)
  }

  return (
    <Popover onOpenChange={(open) => open && void load()}>
      <PopoverTrigger className="cursor-pointer text-left underline decoration-muted-foreground decoration-dotted underline-offset-4 transition-colors hover:text-primary">
        {groupLabels(lines)}
        {lines.length > 1 && (
          <>
            {' '}
            <span className="whitespace-nowrap">· {lines.length} khoản</span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-(--available-height) w-96 max-w-(--available-width) gap-0 divide-y divide-border overflow-y-auto p-0 text-[13px] font-normal"
      >
        {lines.map((line, i) => {
          const href = sourceHref(line)
          return (
            <section key={i} className="space-y-1.5 p-3">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words font-semibold">{line.title}</p>
                {!lump && <span className="shrink-0 font-semibold tabular-nums">{formatVND(line.amount)} ₫</span>}
              </div>
              {line.adjustment && (
                <p className="text-xs text-muted-foreground">
                  Giá cũ <s>{formatVND(line.adjustment.from)} ₫</s>: {line.adjustment.reason}
                </p>
              )}
              {details?.[i] && <Rows rows={details[i]} />}
              {href && (
                <Link prefetch={false} href={href} className="inline-block font-medium text-primary underline">
                  {OPEN_LABELS[line.type]}
                </Link>
              )}
            </section>
          )
        })}
        {!!request.data.surcharge && (
          <p className="p-3 font-medium">{surchargeText(request.data.surcharge, request.data.surchargeNote)}</p>
        )}
        {(lump || !!request.data.surcharge) && (
          <div className="flex items-start justify-between gap-3 p-3 font-semibold">
            <span>Tổng</span>
            <span className="tabular-nums">{formatVND(request.amount)} ₫</span>
          </div>
        )}
        {!details && !error && <p className="p-3 text-muted-foreground">Đang tải chi tiết…</p>}
        {error && <p className="p-3 text-destructive">{error}</p>}
        {footer.length > 0 && (
          <div className="p-3">
            <Rows rows={footer} />
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
