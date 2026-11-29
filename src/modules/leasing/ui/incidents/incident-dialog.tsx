'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { formatDateVN } from '@/domain/dates'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { formatVND } from '@/domain/money'
import type { IncidentStatus } from '@/domain/statuses'
import {
  deleteIncidentAction,
  getIncidentPeekAction,
  setIncidentStatusAction,
  updateIncidentAction,
} from '../../server/incidents/actions'
import { IncidentPeek } from './incident-peek'

type Data = {
  id: string
  facilityId: string
  assigneeId: string | null
  assignees: { id: string; name: string }[]
  canDelete: boolean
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

const PRIORITIES = [
  { value: 'low', label: 'Thấp' },
  { value: 'normal', label: 'Bình thường' },
  { value: 'high', label: 'Cao' },
]

/**
 * Cửa sổ sự cố mở từ bảng hoặc danh sách: xem chi tiết, sửa, đổi trạng thái và xoá ngay trong popup,
 * không rời trang. `startEditing` mở thẳng chế độ sửa (nút Sửa nhanh).
 */
export function IncidentDialog({
  id,
  startEditing = false,
  onClose,
}: {
  id: string
  startEditing?: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(startEditing)
  const [asking, setAsking] = useState(false)
  const [pending, start] = useTransition()
  // Ô sửa
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('normal')
  const [assigneeId, setAssigneeId] = useState('')
  const [cost, setCost] = useState('')
  const [charge, setCharge] = useState(false)
  const [fieldError, setFieldError] = useState<string | null>(null)

  function fill(d: Data) {
    setTitle(d.title)
    setDescription(d.description)
    setPriority(d.priority)
    setAssigneeId(d.assigneeId ?? '')
    setCost(d.cost == null ? '' : String(d.cost))
    setCharge(d.chargeToTenant)
  }

  async function load() {
    const r = await getIncidentPeekAction(id)
    if (r.ok) {
      const d = r.data as Data
      setData(d)
      fill(d)
    } else setError(r.error)
  }

  useEffect(() => {
    let alive = true
    void getIncidentPeekAction(id).then((r) => {
      if (!alive) return
      if (r.ok) {
        const d = r.data as Data
        setData(d)
        fill(d)
      } else setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [id])

  const done = data?.status === 'done'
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

  function save() {
    if (!data) return
    setFieldError(null)
    start(async () => {
      const r = await updateIncidentAction(data.id, {
        title,
        description,
        priority,
        assigneeId: assigneeId || null,
        ...(done ? {} : { cost: cost.trim() === '' ? null : Number(cost), chargeToTenant: charge }),
      })
      if (!r.ok) {
        setFieldError(r.error)
        return
      }
      toast.success('Đã lưu sự cố')
      setEditing(false)
      await load()
      router.refresh()
    })
  }

  return (
    <>
      <FormDialog
        open
        onOpenChange={(o) => !o && onClose()}
        title={editing ? 'Sửa sự cố' : (data?.title ?? 'Sự cố')}
        size="md"
      >
        {!data && !error && <p className="text-sm text-muted-foreground">Đang tải…</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {data && editing && (
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="ie-title">Tiêu đề</Label>
              <Input id="ie-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ie-desc">Mô tả</Label>
              <Textarea id="ie-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ie-priority">Mức độ</Label>
                <OptionSelect id="ie-priority" value={priority} onValueChange={setPriority} options={PRIORITIES} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ie-assignee">Người xử lý</Label>
                <OptionSelect
                  id="ie-assignee"
                  value={assigneeId}
                  onValueChange={setAssigneeId}
                  options={[
                    { value: '', label: '— Chưa giao —' },
                    ...data.assignees.map((a) => ({ value: a.id, label: a.name })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ie-cost">Chi phí (VND)</Label>
                <MoneyInput id="ie-cost" placeholder="0" disabled={done} value={cost} onValueChange={setCost} />
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={charge} disabled={done} onChange={(e) => setCharge(e.target.checked)} />
                Tính cho khách thuê
              </label>
            </div>
            {done && (
              <p className="text-xs text-muted-foreground">Sự cố đã xong nên không sửa được chi phí và tính phí.</p>
            )}
            {fieldError && <p className="text-sm text-destructive">{fieldError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  fill(data)
                  setEditing(false)
                  setFieldError(null)
                }}
              >
                Huỷ
              </Button>
              <Button type="button" disabled={pending || title.trim() === ''} onClick={save}>
                Lưu
              </Button>
            </div>
          </div>
        )}
        {data && !editing && (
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
                Thêm ảnh, gắn sự cố cũ
              </Link>
              <div className="flex flex-wrap gap-2">
                {data.canDelete && (
                  <Button type="button" variant="outline" disabled={pending} onClick={() => setAsking(true)}>
                    Xoá
                  </Button>
                )}
                <Button type="button" variant="outline" disabled={pending} onClick={() => setEditing(true)}>
                  Sửa
                </Button>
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
                        await load()
                        router.refresh()
                      })
                    }
                  >
                    {next[1]}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </FormDialog>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Xoá sự cố ${data?.title ?? ''}?`}
        description="Không thể hoàn tác. Sự cố đã tính phí cho khách thì không xoá được."
        confirmLabel="Xoá"
        destructive
        onConfirm={() =>
          data &&
          start(async () => {
            const r = await deleteIncidentAction(data.id)
            if (!r.ok) {
              toast.error(r.error)
              return
            }
            toast.success('Đã xoá sự cố')
            onClose()
            router.refresh()
          })
        }
      />
    </>
  )
}
