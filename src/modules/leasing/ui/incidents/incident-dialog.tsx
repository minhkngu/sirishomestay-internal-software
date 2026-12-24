'use client'

import { useEffect, useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DateField } from '@/components/date-field'
import { MemberFields } from '@/components/member-fields'
import { PlacesChecklist } from '@/components/places-checklist'
import { PlacesField, sameRoomIds, type PlaceValue } from '@/components/places-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { PickerDialog, type PickerItem } from '@/components/picker-dialog'
import { DetailDeleteButton, DetailEditButton, RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { formatDateVN, todayVN, dayVN } from '@/domain/dates'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS } from '@/domain/incident-labels'
import { roomOrAreaLabel } from '@/domain/location-areas'
import { formatVND } from '@/domain/money'
import type { IncidentStatus } from '@/domain/statuses'
import { AttachmentPhotos, FileUpload } from '@/modules/platform/ui'
import {
  deleteIncidentAction,
  getIncidentEditOptionsAction,
  getIncidentDialogAction,
  setIncidentPlaceDoneAction,
  setIncidentStatusAction,
  updateIncidentAction,
} from '../../server/incidents/actions'
import type { IncidentPayment, IncidentPlace } from '../../server/incidents/service'
import { ContactChip, ContactField, type ContactOption } from '@/modules/contacts/ui'
import { advanceLabel, useAdvanceIncident } from './use-advance-incident'
import { HandlerSuggestions } from './handler-suggestions'
import { IncidentPeek } from './incident-peek'
import { IncidentThread, type IncidentThreadComment } from './incident-thread'

type Data = {
  id: string
  facilityId: string
  roomId: string | null
  assetId: string | null
  assigneeIds: string[]
  followerIds: string[]
  assignees: { id: string; name: string }[]
  followers: { id: string; name: string }[]
  people: { id: string; name: string }[]
  currentUserId: string
  canComment: boolean
  dueOn: string | null
  canDelete: boolean
  canEdit: boolean
  title: string
  description: string
  status: string
  priority: string
  cost: number | null
  costLocked: boolean
  payments: IncidentPayment[]
  createdAt: string
  facilityName: string | null
  roomCode: string | null
  locationArea: string
  places: IncidentPlace[]
  assetLabel: string | null
  assigneeName: string | null
  photos: { id: string; name: string }[]
  links: { id: string; title: string; status: string }[]
  comments?: IncidentThreadComment[]
  contacts: { id: string; name: string; phone: string; group: string }[]
}

type EditOptions = {
  facilities: { id: string; name: string; commonLocations?: string[] }[]
  rooms: { id: string; code: string; facilityId: string }[]
  assets: { id: string; code: string; name: string; category: string; facilityId: string; roomId: string | null }[]
  peopleByFacility: Record<string, { id: string; name: string }[]>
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

const PRIORITY_CHIP: Record<string, string> = {
  high: 'border-rose-200 bg-rose-50 text-rose-700',
  low: 'border-border/80 bg-muted/40 text-muted-foreground',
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
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(startEditing)
  const [asking, setAsking] = useState(false)
  const [pending, start] = useTransition()
  const advancing = useAdvanceIncident((detail) => {
    toast.success('Đã cập nhật trạng thái')
    if (detail) apply(detail as Data)
  }, true)
  // Ô sửa
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('normal')
  const [reportedOn, setReportedOn] = useState('')
  const [assigneeIds, setAssigneeIds] = useState<string[]>([])
  const [followerIds, setFollowerIds] = useState<string[]>([])
  const [dueOn, setDueOn] = useState('')
  const [cost, setCost] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [opts, setOpts] = useState<EditOptions | null>(null)
  const [facilityId, setFacilityId] = useState('')
  const [places, setPlaces] = useState<PlaceValue[]>([])
  const [assetId, setAssetId] = useState('')
  const [relatedIds, setRelatedIds] = useState<string[]>([])
  const [contactIds, setContactIds] = useState<string[]>([])
  const [pickingAsset, setPickingAsset] = useState(false)
  const [pickingLinks, setPickingLinks] = useState(false)

  function fill(d: Data) {
    setTitle(d.title)
    setDescription(d.description)
    setPriority(d.priority)
    setReportedOn(todayVN(new Date(d.createdAt)))
    setAssigneeIds(d.assigneeIds)
    setFollowerIds(d.followerIds)
    setDueOn(d.dueOn ?? '')
    setCost(d.cost == null ? '' : String(d.cost))
    setFacilityId(d.facilityId)
    setPlaces(d.places.map((p) => ({ roomId: p.roomId ?? '', area: p.area })))
    setAssetId(d.assetId ?? '')
  }

  function apply(d: Data) {
    setData(d)
    fill(d)
  }

  async function load() {
    const r = await getIncidentDialogAction(id)
    if (r.ok) apply(r.data as Data)
    else setError(r.error)
  }

  useEffect(() => {
    let alive = true
    void getIncidentDialogAction(id).then((r) => {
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
  // Người đã có sẵn trong sự cố vẫn hiện tên dù nay đã khoá hoặc mất quyền.
  const memberOptions = data
    ? [
        ...new Map(
          [...(opts?.peopleByFacility[facilityId] ?? data.people), ...data.assignees, ...data.followers].map((p) => [
            p.id,
            p,
          ]),
        ).values(),
      ]
    : []
  const canFinish = data?.status === 'in_progress'
  // Đổi trạng thái theo mọi hướng (hoàn tất hoặc mở lại).
  function changeStatus(to: string) {
    if (!data || to === data.status) return
    start(async () => {
      const r = await setIncidentStatusAction(data.id, to as IncidentStatus, true)
      if (!r.ok) return void toast.error(r.error)
      toast.success('Đã cập nhật trạng thái')
      if (r.data.detail) apply(r.data.detail as Data)
    })
  }
  const statusControl = data ? (
    data.canEdit ? (
      <OptionSelect
        id="incident-status"
        ariaLabel="Đổi trạng thái sự cố"
        className="w-40 data-[size=default]:h-8 max-md:data-[size=default]:h-10"
        disabled={pending || advancing.pending}
        value={data.status}
        onValueChange={changeStatus}
        options={(Object.keys(INCIDENT_STATUS_LABELS) as IncidentStatus[]).map((value) => ({
          value,
          label: INCIDENT_STATUS_LABELS[value],
        }))}
      />
    ) : (
      <span className="text-sm font-medium">
        {INCIDENT_STATUS_LABELS[data.status as IncidentStatus] ?? data.status}
      </span>
    )
  ) : null
  // Thông tin chính của sự cố; mục không có giá trị (tài sản, chi phí, đã trả) không hiện để popup gọn.
  const facts: { label: string; value: ReactNode }[] = data
    ? [
        {
          label: 'Mức độ',
          value: (
            <span
              className={cn(
                'inline-block whitespace-nowrap rounded-full border h-5.5 px-2 text-xs leading-none font-medium',
                PRIORITY_CHIP[data.priority] ?? 'border-border/80 bg-card',
              )}
            >
              {INCIDENT_PRIORITY_LABELS[data.priority as keyof typeof INCIDENT_PRIORITY_LABELS] ?? data.priority}
            </span>
          ),
        },
        {
          // Nhiều vị trí thì liệt kê ở danh sách tick bên dưới, ở đây chỉ ghi toà cho khỏi lặp.
          label: data.places.length > 1 ? 'Toà' : 'Vị trí',
          value:
            data.places.length > 1
              ? (data.facilityName ?? '')
              : [data.facilityName, data.places[0]?.label ?? roomOrAreaLabel(data.roomCode, data.locationArea)]
                  .filter(Boolean)
                  .join(' · '),
        },
        { label: 'Người thực hiện', value: data.assigneeName ?? 'Chưa giao' },
        ...(data.followers.length
          ? [{ label: 'Người theo dõi', value: data.followers.map((p) => p.name).join(', ') }]
          : []),
        { label: 'Ngày báo', value: formatDateVN(dayVN(data.createdAt)) },
        ...(data.dueOn ? [{ label: 'Hạn', value: formatDateVN(data.dueOn) }] : []),
        ...(data.assetLabel ? [{ label: 'Tài sản', value: data.assetLabel }] : []),
        ...(data.cost != null ? [{ label: 'Chi phí', value: `${formatVND(data.cost)} đ` }] : []),
      ]
    : []

  const roomsHere = opts?.rooms.filter((r) => r.facilityId === facilityId) ?? []
  const roomIds = sameRoomIds(places)
  const assetsHere =
    opts?.assets.filter(
      (a) => a.facilityId === facilityId && (!roomIds.length || (a.roomId !== null && roomIds.includes(a.roomId))),
    ) ?? []
  const chosenAsset = opts?.assets.find((a) => a.id === assetId)
  const assetItems: PickerItem[] = assetsHere.map((a) => ({
    id: a.id,
    title: `${a.code} · ${a.name}`,
    sub: a.roomId ? `Phòng ${opts?.rooms.find((r) => r.id === a.roomId)?.code ?? ''}` : 'Khu chung hoặc kho',
    tag: a.category || undefined,
  }))
  const rank = (i: EditOptions['pastIncidents'][number]) =>
    assetId && i.assetId === assetId
      ? 0
      : i.roomId && roomIds.includes(i.roomId)
        ? 1
        : i.facilityId === facilityId
          ? 2
          : 3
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
    setPlaces([])
    setAssetId('')
  }
  function changePlaces(next: PlaceValue[]) {
    setPlaces(next)
    const rooms = sameRoomIds(next)
    const a = opts?.assets.find((x) => x.id === assetId)
    // Tài sản ở phòng không còn trong danh sách vị trí thì bỏ chọn tài sản.
    if (a && rooms.length && (!a.roomId || !rooms.includes(a.roomId))) setAssetId('')
  }
  function changeAsset(v: string) {
    setAssetId(v)
    const a = opts?.assets.find((x) => x.id === v)
    if (a?.roomId && !roomIds.includes(a.roomId)) setPlaces((cur) => [...cur, { roomId: a.roomId!, area: '' }])
  }

  function save() {
    if (!data) return
    setFieldError(null)
    start(async () => {
      const r = await updateIncidentAction(
        data.id,
        {
          title,
          description,
          priority,
          reportedOn: reportedOn || undefined,
          assigneeIds,
          followerIds,
          dueOn: dueOn || null,
          facilityId,
          places: places.map((p) => ({ roomId: p.roomId || null, area: p.area })),
          assetId: assetId || null,
          relatedIds,
          ...(opts && opts.contactOptions.length + contactIds.length > 0 ? { contactIds } : {}),
          ...(data.costLocked ? {} : { cost: cost.trim() === '' ? null : Number(cost) }),
        },
        true,
      )
      if (!r.ok) {
        setFieldError(r.error)
        return
      }
      toast.success('Đã lưu sự cố')
      setEditing(false)
      // Vừa bỏ tên mình thì không mở lại được nữa: đóng cửa sổ.
      if (![...assigneeIds, ...followerIds].includes(data.currentUserId)) return onClose()
      if (r.data.detail) apply(r.data.detail as Data)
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
            <div className="space-y-1.5">
              <Label htmlFor="ie-facility" className="text-[13px] font-medium">
                Toà
              </Label>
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
            <PlacesField
              key={facilityId}
              id="ie-room"
              areas={opts?.facilities.find((f) => f.id === facilityId)?.commonLocations}
              rooms={roomsHere}
              value={places}
              disabled={!opts}
              onChange={changePlaces}
            />
            <div className="space-y-1.5">
              <Label htmlFor="ie-asset" className="text-[13px] font-medium">
                Tài sản liên quan (tuỳ chọn)
              </Label>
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
                    {chosenAsset
                      ? `${chosenAsset.code} · ${chosenAsset.name}`
                      : (data.assetLabel ?? 'Không gắn tài sản')}
                  </span>
                </Button>
                {assetId && <RowRemoveButton label="Bỏ tài sản" onClick={() => changeAsset('')} />}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ie-title" className="text-[13px] font-medium">
                Tiêu đề
              </Label>
              <Input id="ie-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ie-desc" className="text-[13px] font-medium">
                Mô tả
              </Label>
              <Textarea id="ie-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="ie-priority" className="text-[13px] font-medium">
                  Mức độ
                </Label>
                <OptionSelect id="ie-priority" value={priority} onValueChange={setPriority} options={PRIORITIES} />
              </div>
              <DateField
                id="ie-reported-on"
                label="Ngày báo"
                value={reportedOn}
                onValueChange={setReportedOn}
                startYear={new Date().getFullYear() - 3}
                endYear={new Date().getFullYear()}
                maxDate={todayVN()}
                required
              />
              <DateField id="ie-due" label="Hạn" value={dueOn} onValueChange={setDueOn} clearable />
              <div className="space-y-1.5">
                <Label htmlFor="ie-cost" className="text-[13px] font-medium">
                  Chi phí (VND)
                </Label>
                <MoneyInput
                  id="ie-cost"
                  placeholder="0"
                  disabled={data.costLocked}
                  value={cost}
                  onValueChange={setCost}
                />
                {data.costLocked && (
                  <p className="text-xs text-muted-foreground">Đã tính phí cho khách nên không sửa được.</p>
                )}
              </div>
            </div>
            {!done && (
              <HandlerSuggestions
                title={title}
                description={description}
                staffIds={(opts?.peopleByFacility[facilityId] ?? data.people).map((a) => a.id)}
                contactIds={(opts?.contactOptions ?? []).map((c) => c.id)}
                chosenStaffIds={[...assigneeIds, ...followerIds]}
                chosenContactIds={contactIds}
                onPickStaff={(id) => setAssigneeIds((c) => [...c, id])}
                onPickContact={(id) => setContactIds((c) => [...c, id])}
              />
            )}
            <MemberFields
              subject="sự cố"
              people={memberOptions}
              currentUserId={data.currentUserId}
              assigneeIds={assigneeIds}
              followerIds={followerIds}
              onAssigneesChange={setAssigneeIds}
              onFollowersChange={setFollowerIds}
            />
            {!!opts && opts.contactOptions.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[13px] font-medium">Thợ, nhà cung cấp (tuỳ chọn)</span>
                <ContactField
                  options={opts.contactOptions}
                  value={contactIds}
                  onChange={setContactIds}
                  facilities={opts.facilities}
                  label="Chọn thợ, nhà cung cấp"
                />
              </div>
            )}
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
              <span className="block text-[13px] font-medium">Ảnh</span>
              <AttachmentPhotos photos={data.photos} readOnly={!data.canEdit} onDeleted={() => void load()} />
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
              <Button
                type="button"
                disabled={pending || title.trim() === '' || assigneeIds.length === 0}
                onClick={save}
              >
                Lưu
              </Button>
            </div>
          </div>
        )}
        {data && !editing && (
          <div className="space-y-4">
            <dl className="grid gap-x-4 gap-y-3 rounded-xl border border-border/60 bg-muted/30 p-3 sm:grid-cols-2">
              {facts.map((f) => (
                <div key={f.label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{f.label}</dt>
                  <dd className="mt-0.5 break-words text-sm font-medium whitespace-pre-line">{f.value}</dd>
                </div>
              ))}
            </dl>
            {data.payments.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Đã trả</p>
                <div className="overflow-hidden rounded-xl border border-border/60">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-1.5 text-left font-medium">Ngày</th>
                        <th className="px-3 py-1.5 text-right font-medium">Số tiền</th>
                        <th className="px-3 py-1.5 text-left font-medium">Nguồn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {data.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-3 py-1.5 whitespace-nowrap">{formatDateVN(p.occurredOn)}</td>
                          <td className="px-3 py-1.5 text-right font-medium whitespace-nowrap tabular-nums">
                            {formatVND(p.amount)} đ
                          </td>
                          {/* Cột đã ghi "Nguồn" nên bỏ chữ "Từ" ở đầu */}
                          <td className="px-3 py-1.5">{p.paidBy.replace(/^Từ /, '')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <PlacesChecklist
              title="Vị trí cần xử lý"
              places={data.places}
              canEdit={data.canEdit}
              save={setIncidentPlaceDoneAction}
              onChanged={(placeId, done) =>
                setData(
                  (cur) => cur && { ...cur, places: cur.places.map((p) => (p.id === placeId ? { ...p, done } : p)) },
                )
              }
            />
            {data.description && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Mô tả</p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{data.description}</p>
              </div>
            )}
            {data.photos.length > 0 && (
              <AttachmentPhotos photos={data.photos} readOnly={!data.canEdit} onDeleted={() => void load()} />
            )}
            {data.contacts.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Thợ, nhà cung cấp</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.contacts.map((c) => (
                    <ContactChip key={c.id} contact={c} />
                  ))}
                </div>
              </div>
            )}
            {data.links.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Sự cố cũ để tham khảo</p>
                <ul className="space-y-1">
                  {data.links.map((l) => (
                    <li key={l.id}>
                      <IncidentPeek id={l.id} title={l.title} className="text-left text-sm underline" />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <IncidentThread incidentId={data.id} canPost={data.canComment} initial={data.comments} />
            <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 bg-popover px-1 pt-3 pb-1">
              <div className="flex items-center gap-2">
                <Label htmlFor="incident-status" className="text-xs text-muted-foreground">
                  Trạng thái
                </Label>
                {statusControl}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {data.canEdit && <DetailEditButton disabled={pending} onClick={() => setEditing(true)} />}
                {data.canDelete && <DetailDeleteButton disabled={pending} onClick={() => setAsking(true)} />}
                {data.canEdit && canFinish && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={pending || advancing.pending}
                    onClick={() => advancing.advance(data.id)}
                  >
                    {advanceLabel(advancing.busyId === data.id)}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </FormDialog>
      {pickingAsset && (
        <PickerDialog
          open
          onOpenChange={(o) => !o && setPickingAsset(false)}
          title="Chọn tài sản"
          description={roomIds.length ? 'Đang lọc theo các phòng đã chọn.' : 'Đang lọc theo toà đã chọn.'}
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
        description="Không thể hoàn tác. Khoản đã tính phí cho khách vẫn giữ trong hợp đồng."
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
          })
        }
      />
    </>
  )
}
