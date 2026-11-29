'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { formatVND } from '@/domain/money'
import type { IncidentStatus } from '@/domain/statuses'
import { getIncidentPeekAction, setIncidentStatusAction } from '../../server/incidents/actions'
import { IncidentPeek } from './incident-peek'

type Data = {
  id: string
  title: string
  description: string
  status: string
  priority: string
  cost: number | null
  chargeToTenant: boolean
  createdAt: string
  facilityName: string | null
  roomCode: string | null
  assetLabel: string | null
  assigneeName: string | null
  photos: { id: string; name: string }[]
  links: { id: string; title: string; status: string }[]
}

const NEXT: Record<string, ['in_progress' | 'done', string]> = {
  new: ['in_progress', 'Nhận xử lý'],
  in_progress: ['done', 'Hoàn tất'],
}

/** Cửa sổ chi tiết sự cố mở từ bảng: xem đủ thông tin, đổi trạng thái ngay, không rời danh sách. */
export function IncidentDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const router = useRouter()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  useEffect(() => {
    let alive = true
    void getIncidentPeekAction(id).then((r) => {
      if (!alive) return
      if (r.ok) setData(r.data as Data)
      else setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [id])

  const next = data ? NEXT[data.status] : undefined
  const rows: [string, string][] = data
    ? [
        ['Trạng thái', INCIDENT_STATUS_LABELS[data.status as IncidentStatus] ?? data.status],
        ['Mức độ', INCIDENT_PRIORITY_LABELS[data.priority as keyof typeof INCIDENT_PRIORITY_LABELS] ?? data.priority],
        ['Toà', data.facilityName ?? '—'],
        ['Phòng', data.roomCode ?? 'Khu chung'],
        ['Tài sản', data.assetLabel ?? '—'],
        ['Người xử lý', data.assigneeName ?? 'Chưa giao'],
        ['Báo ngày', formatDateVN(data.createdAt.slice(0, 10))],
        [
          'Chi phí',
          data.cost != null ? `${formatVND(data.cost)} đ${data.chargeToTenant ? ' (tính cho khách)' : ''}` : '—',
        ],
      ]
    : []

  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={data?.title ?? 'Sự cố'} size="md">
      {!data && !error && <p className="text-sm text-muted-foreground">Đang tải…</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {data && (
        <div className="space-y-4">
          <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="break-words font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {data.description && (
            <div className="space-y-1">
              <p className="text-[13px] font-medium">Mô tả</p>
              <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-2.5 text-sm">{data.description}</p>
            </div>
          )}
          {data.photos.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {data.photos.length} ảnh:{' '}
              {data.photos.map((p, i) => (
                <a key={p.id} href={`/api/files/${p.id}`} target="_blank" rel="noreferrer" className="underline">
                  {p.name || `Ảnh ${i + 1}`}
                  {i < data.photos.length - 1 ? ', ' : ''}
                </a>
              ))}
            </p>
          )}
          <div className="space-y-1">
            <p className="text-[13px] font-medium">Sự cố cũ để tham khảo</p>
            {data.links.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa gắn sự cố cũ nào.</p>
            ) : (
              <ul className="space-y-1">
                {data.links.map((l) => (
                  <li key={l.id}>
                    <IncidentPeek id={l.id} title={l.title} className="text-left text-sm underline" />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <Link href={`/incidents/${data.id}`} className="text-sm font-medium text-primary underline">
              Mở trang đầy đủ (thêm ảnh, gắn sự cố cũ)
            </Link>
            {next && (
              <Button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await setIncidentStatusAction(data.id, next[0])
                    if (!r.ok) {
                      toast.error(r.error)
                      return
                    }
                    toast.success(next[1] === 'Hoàn tất' ? 'Đã hoàn tất sự cố' : 'Đã nhận xử lý')
                    onClose()
                    router.refresh()
                  })
                }
              >
                {next[1]}
              </Button>
            )}
          </div>
        </div>
      )}
    </FormDialog>
  )
}
