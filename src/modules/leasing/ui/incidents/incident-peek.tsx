'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { roomOrAreaLabel } from '@/domain/location-areas'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatDateVN, dayVN } from '@/domain/dates'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import type { IncidentStatus } from '@/domain/statuses'
import { formatVND } from '@/domain/money'
import { StatusChip, type StatusTone } from '@/components/status-chip'
import { getIncidentPeekAction } from '../../server/incidents/actions'
import type { IncidentPayment } from '../../server/incidents/service'
import { paymentsText } from './incident-payments'

const STATUS_TONE: Record<string, StatusTone> = { new: 'warn', in_progress: 'warn', done: 'ok', cancelled: 'muted' }

type Peek = {
  id: string
  title: string
  description: string
  status: string
  priority: string
  cost: number | null
  createdAt: string
  dueOn: string | null
  facilityName: string | null
  roomCode: string | null
  locationArea: string
  places: { label: string; done: boolean }[]
  assetLabel: string | null
  assigneeName: string | null
  photos: { id: string; name: string }[]
  links: { id: string; title: string }[]
  contacts: { name: string; phone: string }[]
  payments: IncidentPayment[]
}

/** Tiêu đề sự cố; bấm vào hiện ô nhỏ bên cạnh với đủ thông tin để tham khảo, không rời trang đang làm. */
export function IncidentPeek({
  id,
  title,
  className,
  openOnHover,
  side = 'right',
  newTab,
  children,
  label,
}: {
  id: string
  title: string
  /** Thay chữ tiêu đề trên nút mở (vd. biểu tượng). */
  children?: ReactNode
  /** Tên đọc cho trình đọc màn hình khi nút mở không có chữ. */
  label?: string
  className?: string
  /** Rê chuột là hiện, không cần bấm. */
  openOnHover?: boolean
  side?: 'right' | 'bottom'
  /** Mở trang chi tiết ở tab mới, khi đang nhập dở một form. */
  newTab?: boolean
}) {
  const [data, setData] = useState<Peek | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    if (data) return
    setError(null)
    const r = await getIncidentPeekAction(id)
    if (r.ok) setData(r.data as Peek)
    else setError(r.error)
  }

  const rows: [string, string][] = data
    ? [
        ['Mức độ', INCIDENT_PRIORITY_LABELS[data.priority as keyof typeof INCIDENT_PRIORITY_LABELS] ?? data.priority],
        ['Toà', data.facilityName ?? '—'],
        [
          'Vị trí',
          data.places.length > 1
            ? data.places.map((p) => `${p.done ? '✓' : '○'} ${p.label}`).join('\n')
            : roomOrAreaLabel(data.roomCode, data.locationArea),
        ],
        ...(data.assetLabel ? [['Tài sản', data.assetLabel] as [string, string]] : []),
        ['Người thực hiện', data.assigneeName || 'Chưa giao'],
        ...(data.contacts.length
          ? [
              [
                'Thợ, nhà cung cấp',
                data.contacts.map((c) => (c.phone ? `${c.name} (${c.phone})` : c.name)).join(', '),
              ] as [string, string],
            ]
          : []),
        ['Ngày báo', formatDateVN(dayVN(data.createdAt))],
        ...(data.dueOn ? [['Hạn', formatDateVN(data.dueOn)] as [string, string]] : []),
        ...(data.cost != null ? [['Chi phí', `${formatVND(data.cost)} đ`] as [string, string]] : []),
        ...(data.payments.length ? [['Đã trả', paymentsText(data.payments)] as [string, string]] : []),
        ...(data.links.length ? [['Sự cố cũ', data.links.map((l) => l.title).join(', ')] as [string, string]] : []),
      ]
    : []

  return (
    <Popover onOpenChange={(open) => open && void load()}>
      <PopoverTrigger
        openOnHover={openOnHover}
        delay={150}
        render={<button type="button" aria-label={label} className={className ?? 'text-left text-sm underline'} />}
      >
        {children ?? title}
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        sideOffset={10}
        className="max-h-(--available-height) w-80 gap-3 overflow-y-auto p-3.5"
      >
        {!data && !error && <p className="text-sm text-muted-foreground">Đang tải…</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {data && (
          <>
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 break-words font-semibold leading-snug">{data.title}</p>
              <StatusChip tone={STATUS_TONE[data.status] ?? 'warn'}>
                {INCIDENT_STATUS_LABELS[data.status as IncidentStatus] ?? data.status}
              </StatusChip>
            </div>
            <dl className="grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1.5 border-t border-border/60 pt-2.5 text-[13px]">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-words font-medium whitespace-pre-line">{v}</dd>
                </div>
              ))}
            </dl>
            {data.description && (
              <p className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-2 text-[13px]">
                {data.description}
              </p>
            )}
            {data.photos.length > 0 && (
              <p className="text-[13px] text-muted-foreground">
                {data.photos.length} ảnh:{' '}
                {data.photos.map((p, i) => (
                  <a key={p.id} href={`/api/files/${p.id}`} target="_blank" rel="noreferrer" className="underline">
                    {p.name || `Ảnh ${i + 1}`}
                    {i < data.photos.length - 1 ? ', ' : ''}
                  </a>
                ))}
              </p>
            )}
            <Link
              href={`/incidents/${data.id}`}
              target={newTab ? '_blank' : undefined}
              className="text-[13px] font-medium text-primary underline"
            >
              Mở trang chi tiết
            </Link>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
