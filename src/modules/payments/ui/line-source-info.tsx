'use client'

import { Fragment } from 'react'
import Link from 'next/link'
import { InfoIcon as Info } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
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

const ICON_TRIGGER =
  'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground'

/**
 * Tên khoản có liên kết: rê chuột (hoặc chạm) thấy khoản gốc là gì mà không phải rời phiếu đang lập.
 * `icon` thì chỉ hiện nút ⓘ (bấm mới mở), dùng trong danh sách chọn nơi mỗi dòng đã đầy chữ.
 */
export function LineSourceInfo({ type, source, icon }: { type: LineType; source: SourceOption; icon?: boolean }) {
  const label = `Xem nhanh ${source.title}`
  // Sự cố có sẵn ô xem nhanh đầy đủ (người xử lý, tài sản, ảnh…), tải khi mở.
  if (type === 'incident')
    return icon ? (
      <IncidentPeek id={source.id} title={source.title} label={label} className={ICON_TRIGGER} side="right" newTab>
        <Info className="size-4" />
      </IncidentPeek>
    ) : (
      <IncidentPeek id={source.id} title={source.title} className={TRIGGER} openOnHover side="bottom" newTab />
    )
  const href = sourceHref({ type, sourceId: source.id })
  return (
    <Popover>
      {icon ? (
        <PopoverTrigger aria-label={label} title="Xem nhanh" className={cn(ICON_TRIGGER)}>
          <Info className="size-4" />
        </PopoverTrigger>
      ) : (
        <PopoverTrigger openOnHover delay={150} className={TRIGGER}>
          {source.title}
        </PopoverTrigger>
      )}
      <PopoverContent align="start" side={icon ? 'right' : 'bottom'} className="w-72 gap-1.5 p-3 text-xs">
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
          <Link prefetch={false} href={href} target="_blank" className="font-medium text-primary underline">
            {OPEN_LABELS[type]}
          </Link>
        )}
      </PopoverContent>
    </Popover>
  )
}
