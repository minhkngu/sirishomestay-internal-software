'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { PickerDialog, type PickerItem } from '@/components/picker-dialog'
import { DetailDeleteButton, DetailEditButton, RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { formatDateVN } from '@/domain/dates'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { formatVND } from '@/domain/money'
import type { IncidentStatus } from '@/domain/statuses'
import { deleteFileAction } from '@/modules/platform/actions'
import { FileUpload } from '@/modules/platform/ui'
import {
  deleteIncidentAction,
  getIncidentEditOptionsAction,
  getIncidentPeekAction,
  updateIncidentAction,
} from '../../server/incidents/actions'
import { ContactChip, ContactField, type ContactOption } from '@/modules/contacts/ui'
import { useAdvanceIncident } from './receive-incident'
import { HandlerKindField, type HandlerKind } from './handler-kind-field'
import { HandlerSuggestions } from './handler-suggestions'
import { IncidentPeek } from './incident-peek'

type Data = {
  id: string
  facilityId: string
  roomId: string | null
  assetId: string | null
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
  contacts: { id: string; name: string; phone: string; group: string }[]
}

type EditOptions = {
  facilities: { id: string; name: string }[]
  rooms: { id: string; code: string; facilityId: string }[]
  assets: { id: string; code: string; name: string; category: string; facilityId: string; roomId: string | null }[]
  assigneesByFacility: Record<string, { id: string; name: string }[]>
  pastIncidents: {
    id: string
    title: string
    status: string
    facilityId: string
    roomId: string | null
    assetId: string | null
    place: string
  }[]
  relatedIds: string[]
  contactIds: string[]
  contactOptions: ContactOption[]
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
  titleHint,
  onClose,
}: {
  id: string
  startEditing?: boolean
  /** Tiêu đề đã biết từ danh sách, hiện ngay trong lúc tải chi tiết. */
  titleHint?: string
  onClose: () => void
}) {
  const router = useRouter()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(startEditing)
  const [asking, setAsking] = useState(false)
  const [pending, start] = useTransition()
  const advancing = useAdvanceIncident(() => {
    toast.success('Đã cập nhật trạng thái')
    void load()
    router.refresh()
  })
  // Ô sửa
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('normal')
  const [assigneeId, setAssigneeId] = useState('')
  const [cost, setCost] = useState('')
  const [charge, setCharge] = useState(false)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [opts, setOpts] = useState<EditOptions | null>(null)
  const [facilityId, setFacilityId] = useState('')
  const [roomId, setRoomId] = useState('')
  const [assetId, setAssetId] = useState('')
  const [relatedIds, setRelatedIds] = useState<string[]>([])
  const [contactIds, setContactIds] = useState<string[]>([])
  const [kindChoice, setKindChoice] = useState<HandlerKind | null>(null)
  const [pickingAsset, setPickingAsset] = useState(false)
  const [pickingLinks, setPickingLinks] = useState(false)

  function fill(d: Data) {
    setTitle(d.title)
    setDescription(d.description)
    setPriority(d.priority)
    setAssigneeId(d.assigneeId ?? '')
    setCost(d.cost == null ? '' : String(d.cost))
    setCharge(d.chargeToTenant)
    setFacilityId(d.facilityId)
    setRoomId(d.roomId ?? '')
    setAssetId(d.assetId ?? '')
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

  // Vào chế độ sửa thì nạp danh sách toà, phòng, tài sản, người xử lý, sự cố cũ
  useEffect(() => {
    if (!editing || opts) return
    let alive = true
    void getIncidentEditOptionsAction(id).then((r) => {
      if (!alive) return
      if (r.ok) {
        const o = r.data as EditOptions
        setOpts(o)
        setRelatedIds(o.relatedIds)
        setContactIds(o.contactIds)
      } else setFieldError(r.error)
    })
    return () => {
      alive = false
    }
  }, [editing, opts, id])

  const done = data?.status === 'done'
  // Loại người xử lý: theo lựa chọn của người dùng, chưa chọn thì suy từ dữ liệu (chỉ có liên hệ → bên ngoài)
  const kind: HandlerKind = kindChoice ?? (contactIds.length > 0 && !assigneeId ? 'external' : 'staff')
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

  const roomsHere = opts?.rooms.filter((r) => r.facilityId === facilityId) ?? []
  const assetsHere = opts?.assets.filter((a) => a.facilityId === facilityId && (!roomId || a.roomId === roomId)) ?? []
  const chosenAsset = opts?.assets.find((a) => a.id === assetId)
  const assetItems: PickerItem[] = assetsHere.map((a) => ({
    id: a.id,
    title: `${a.code} · ${a.name}`,
    sub: a.roomId ? `Phòng ${opts?.rooms.find((r) => r.id === a.roomId)?.code ?? ''}` : 'Khu chung hoặc kho',
    tag: a.category || undefined,
  }))
  const rank = (i: EditOptions['pastIncidents'][number]) =>
    assetId && i.assetId === assetId ? 0 : roomId && i.roomId === roomId ? 1 : i.facilityId === facilityId ? 2 : 3
  const pastItems: PickerItem[] = [...(opts?.pastIncidents ?? [])]
    .sort((a, b) => rank(a) - rank(b))
    .map((i) => ({
      id: i.id,
      title: i.title,
      sub: i.place,
      tag: INCIDENT_STATUS_LABELS[i.status as IncidentStatus] ?? i.status,
    }))
  const linked = relatedIds
    .map((rid) => opts?.pastIncidents.find((i) => i.id === rid))
    .filter((i): i is EditOptions['pastIncidents'][number] => !!i)

  function changeFacility(v: string) {
    setFacilityId(v)
    setRoomId('')
    setAssetId('')
    setAssigneeId('')
  }
  function changeRoom(v: string) {
    setRoomId(v)
    const a = opts?.assets.find((x) => x.id === assetId)
    if (a && v && a.roomId !== v) setAssetId('')
  }
  function changeAsset(v: string) {
    setAssetId(v)
    const a = opts?.assets.find((x) => x.id === v)
    if (a?.roomId) setRoomId(a.roomId)
  }

  function save() {
    if (!data) return
    setFieldError(null)
    start(async () => {
      const r = await updateIncidentAction(data.id, {
        title,
        description,
        priority,
        assigneeId: assigneeId || null,
        facilityId,
        roomId: roomId || null,
        assetId: assetId || null,
        relatedIds,
        ...(opts && opts.contactOptions.length + contactIds.length > 0 ? { contactIds } : {}),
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
        title={editing ? 'Sửa sự cố' : (data?.title ?? titleHint ?? 'Sự cố')}
        size="md"
      >
        {!data && !error && <p className="text-sm text-muted-foreground">Đang tải…</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {data && editing && (
          <div className="space-y-3.5">
            <fieldset className="grid gap-3 rounded-xl border border-border/70 p-3 sm:grid-cols-3">
              <legend className="px-1 text-[13px] font-medium">Vị trí sự cố</legend>
              <div className="space-y-1.5">
                <Label htmlFor="ie-facility">Toà</Label>
                <OptionSelect
                  id="ie-facility"
                  value={facilityId}
                  onValueChange={changeFacility}
                  disabled={!opts}
                  options={(opts?.facilities ?? [{ id: data.facilityId, name: data.facilityName ?? '' }]).map((f) => ({
                    value: f.id,
                    label: f.name,
                  }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ie-room">Phòng</Label>
                <OptionSelect
                  id="ie-room"
                  value={roomId}
                  onValueChange={changeRoom}
                  disabled={!opts}
                  options={[
                    { value: '', label: 'Khu chung (không gắn phòng)' },
                    ...roomsHere.map((r) => ({ value: r.id, label: `Phòng ${r.code}` })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ie-asset">Tài sản</Label>
                <div className="flex gap-1.5">
                  <Button
                    id="ie-asset"
                    type="button"
                    variant="outline"
                    disabled={!opts}
                    className="min-w-0 flex-1 justify-start font-normal"
                    aria-haspopup="dialog"
                    onClick={() => setPickingAsset(true)}
                  >
                    <span className="truncate">
                      {chosenAsset ? `${chosenAsset.code} · ${chosenAsset.name}` : (data.assetLabel ?? 'Chọn tài sản…')}
                    </span>
                  </Button>
                  {assetId && <RowRemoveButton label="Bỏ tài sản" onClick={() => changeAsset('')} />}
                </div>
              </div>
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="ie-title">Tiêu đề</Label>
              <Input id="ie-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ie-desc">Mô tả</Label>
              <Textarea id="ie-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            {!done && (
              <HandlerSuggestions
                title={title}
                description={description}
                staffIds={(opts?.assigneesByFacility[facilityId] ?? data.assignees).map((a) => a.id)}
                contactIds={(opts?.contactOptions ?? []).map((c) => c.id)}
                chosenStaffId={assigneeId}
                chosenContactIds={contactIds}
                onPickStaff={(id) => {
                  setKindChoice('staff')
                  setAssigneeId(id)
                  setContactIds([])
                }}
                onPickContact={(id) => {
                  setKindChoice('external')
                  setAssigneeId('')
                  setContactIds((c) => [...c, id])
                }}
              />
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ie-priority">Mức độ</Label>
                <OptionSelect id="ie-priority" value={priority} onValueChange={setPriority} options={PRIORITIES} />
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
            <HandlerKindField
              kind={kind}
              onKindChange={(k) => {
                setKindChoice(k)
                if (k === 'external') setAssigneeId('')
                else setContactIds([])
              }}
              allowExternal={!!opts && opts.contactOptions.length > 0}
              staff={
                <OptionSelect
                  id="ie-assignee"
                  value={assigneeId}
                  onValueChange={setAssigneeId}
                  options={[
                    { value: '', label: '— Chưa giao —' },
                    ...(opts?.assigneesByFacility[facilityId] ?? data.assignees).map((a) => ({
                      value: a.id,
                      label: a.name,
                    })),
                  ]}
                />
              }
              external={
                <ContactField
                  options={opts?.contactOptions ?? []}
                  value={contactIds}
                  onChange={setContactIds}
                  facilities={opts?.facilities ?? []}
                  label="Chọn thợ, nhà cung cấp"
                />
              }
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium">Sự cố cũ để tham khảo</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!opts}
                  onClick={() => setPickingLinks(true)}
                >
                  {linked.length ? 'Sửa danh sách' : 'Gắn sự cố cũ'}
                </Button>
              </div>
              {linked.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {linked.map((l) => (
                    <li
                      key={l.id}
                      className="inline-flex max-w-full items-center gap-1 rounded-lg border border-border/70 py-0.5 pl-2.5 pr-0.5 text-sm"
                    >
                      <span className="truncate">{l.title}</span>
                      <RowRemoveButton
                        label={`Bỏ ${l.title}`}
                        onClick={() => setRelatedIds((cur) => cur.filter((x) => x !== l.id))}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="space-y-1.5">
              <span className="text-[13px] font-medium">Ảnh</span>
              {data.photos.length > 0 && (
                <ul className="space-y-1">
                  {data.photos.map((ph, i) => (
                    <li key={ph.id} className="flex items-center justify-between gap-2 text-sm">
                      <a href={`/api/files/${ph.id}`} target="_blank" rel="noreferrer" className="truncate underline">
                        {ph.name || `Ảnh ${i + 1}`}
                      </a>
                      <RowRemoveButton
                        label={`Xoá ${ph.name || `ảnh ${i + 1}`}`}
                        onClick={() =>
                          start(async () => {
                            const r = await deleteFileAction(ph.id)
                            if (!r.ok) toast.error(r.error)
                            else await load()
                          })
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
              <FileUpload
                ownerType="incident_photo"
                ownerId={data.id}
                capture
                multiple
                label="Chụp hoặc tải ảnh"
                size="sm"
                variant="outline"
                onUploaded={() => void load()}
              />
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
            {data.contacts.length > 0 && (
              <div className="space-y-1">
                <p className="text-[13px] font-medium">Thợ, nhà cung cấp</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.contacts.map((c) => (
                    <ContactChip key={c.id} contact={c} />
                  ))}
                </div>
              </div>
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
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
              <div className="flex flex-wrap gap-2">
                <DetailEditButton disabled={pending} onClick={() => setEditing(true)} />
                {data.canDelete && <DetailDeleteButton disabled={pending} onClick={() => setAsking(true)} />}
                {next && (
                  <Button
                    type="button"
                    disabled={pending || advancing.pending}
                    onClick={() => advancing.advance(data.id, next[0])}
                  >
                    {next[1]}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </FormDialog>
      {advancing.dialog}
      {pickingAsset && (
        <PickerDialog
          open
          onOpenChange={(o) => !o && setPickingAsset(false)}
          title="Chọn tài sản"
          description={roomId ? 'Đang lọc theo phòng đã chọn.' : 'Đang lọc theo toà đã chọn.'}
          items={assetItems}
          selected={assetId ? [assetId] : []}
          searchPlaceholder="Tìm theo mã hoặc tên tài sản"
          tagPlaceholder="Mọi loại tài sản"
          emptyText="Không có tài sản nào ở vị trí này."
          onConfirm={(ids) => changeAsset(ids[0] ?? '')}
        />
      )}
      {pickingLinks && (
        <PickerDialog
          open
          multiple
          onOpenChange={(o) => !o && setPickingLinks(false)}
          title="Gắn sự cố cũ"
          description="Sự cố cùng tài sản, cùng phòng hiện lên đầu."
          items={pastItems}
          selected={relatedIds}
          searchPlaceholder="Tìm theo tiêu đề sự cố"
          tagPlaceholder="Mọi trạng thái"
          confirmLabel="Gắn vào sự cố"
          emptyText="Chưa có sự cố nào để gắn."
          onConfirm={(ids) => setRelatedIds(ids.slice(0, 10))}
        />
      )}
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
