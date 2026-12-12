'use client'

import { Fragment } from 'react'
import Link from 'next/link'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { IncidentPeek } from '@/modules/leasing/ui'
import { sourceHref, type LineType } from '../domain/payment-request'
import type { SourceOption } from '../server/requests/sources'

const OPEN_LABELS: Partial<Record<LineType, string>> = {
  maintenance: 'Mở bảo trì định kỳ',
  purchase: 'Mở mua hàng',
  advance: 'Mở quỹ tiền mặt',
}

const TRIGGER = 'cursor-pointer text-left underline decoration-muted-foreground decoration-dotted underline-offset-4'

/** Tên khoản có liên kết: rê chuột (hoặc chạm) thấy khoản gốc là gì mà không phải rời phiếu đang lập. */
export function LineSourceInfo({ type, source }: { type: LineType; source: SourceOption }) {
  // Sự cố có sẵn ô xem nhanh đầy đủ (người xử lý, tài sản, ảnh…), tải khi mở.
  if (type === 'incident')
    return <IncidentPeek id={source.id} title={source.title} className={TRIGGER} openOnHover side="bottom" newTab />
  const href = sourceHref({ type, sourceId: source.id })
  return (
    <Popover>
      <PopoverTrigger openOnHover delay={150} className={TRIGGER}>
        {source.title}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-1.5 p-3 text-xs">
        <PopoverTitle className="text-[13px]">{source.title}</PopoverTitle>
        <dl className="grid max-h-72 grid-cols-[auto_1fr] gap-x-3 gap-y-1 overflow-y-auto">
          {source.details.map(([label, value]) => (
            <Fragment key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words whitespace-pre-line">{value}</dd>
            </Fragment>
          ))}
        </dl>
        {href && (
          // Mở tab mới để không mất phiếu đang lập.
          <Link href={href} target="_blank" className="font-medium text-primary underline">
            {OPEN_LABELS[type]}
          </Link>
        )}
      </PopoverContent>
    </Popover>
  )
}
