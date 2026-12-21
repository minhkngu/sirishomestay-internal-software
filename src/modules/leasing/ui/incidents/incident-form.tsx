'use client'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { OptionSelect } from '@/components/option-select'
import { PickerDialog, type PickerItem } from '@/components/picker-dialog'
import { RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useInRouteModal } from '@/components/route-modal-context'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import { todayVN } from '@/domain/dates'
import { uploadOne } from '@/modules/platform/ui'
import { createIncidentAction } from '../../server/incidents/actions'
import { HandlerKindField, type HandlerKind } from './handler-kind-field'
import { HandlerSuggestions } from './handler-suggestions'
import { IncidentPhotoField } from './incident-photo-field'
import { IncidentPlacesField, sameRoomIds, type PlaceValue } from './incident-places-field'
import { IncidentPeek } from './incident-peek'

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Thấp' },
  { value: 'normal', label: 'Bình thường' },
  { value: 'high', label: 'Cao' },
]

type Place = { id: string; name: string; commonLocations?: string[] }
type RoomOption = { id: string; code: string; facilityId: string }
type AssetOption = {
  id: string
  code: string
  name: string
  category: string
  facilityId: string
  roomId: string | null
}
/** Sự cố cũ để gắn tham khảo. `place` là dòng mô tả sẵn (toà, phòng, trạng thái, ngày). */
export type PastIncident = {
  id: string
  title: string
  place: string
  status: string
  facilityId: string
  roomId: string | null
  assetId: string | null
}

export function IncidentForm({
  facilities,
  rooms,
  assets,
  assigneesByFacility,
  contactOptions,
  pastIncidents,
  initial,
}: {
  facilities: Place[]
  rooms: RoomOption[]
  assets: AssetOption[]
  assigneesByFacility: Record<string, { id: string; name: string }[]>
  /** null: người dùng không có quyền Liên hệ, ẩn ô thợ / nhà cung cấp. */
  contactOptions: ContactOption[] | null
  pastIncidents: PastIncident[]
  initial: { facilityId?: string; roomId?: string; assetId?: string }
}) {
  const router = useRouter()
  const inModal = useInRouteModal()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [priority, setPriority] = useState('normal')
  const [facilityId, setFacilityId] = useState(initial.facilityId ?? facilities[0]?.id ?? '')
  const [places, setPlaces] = useState<PlaceValue[]>(() =>
    initial.roomId ? [{ roomId: initial.roomId, area: '' }] : [],
  )
  const [reportedOn, setReportedOn] = useState(() => todayVN())
  const [assetId, setAssetId] = useState(initial.assetId ?? '')
  const [assigneeId, setAssigneeId] = useState('')
  const [pickingAsset, setPickingAsset] = useState(false)
  const [pickingLinks, setPickingLinks] = useState(false)
  const [relatedIds, setRelatedIds] = useState<string[]>([])
  const [contactIds, setContactIds] = useState<string[]>([])
  const [kind, setKind] = useState<HandlerKind>('staff')
  const [titleText, setTitleText] = useState('')
  const [descText, setDescText] = useState('')
  const [photos, setPhotos] = useState<File[]>([])

  const roomsOfFacility = rooms.filter((r) => r.facilityId === facilityId)
  const roomIds = sameRoomIds(places)
  // Tài sản của toà; đã chọn phòng thì chỉ hiện tài sản đang ở các phòng đó
  const assetsHere = assets.filter(
    (a) => a.facilityId === facilityId && (!roomIds.length || (a.roomId !== null && roomIds.includes(a.roomId))),
  )
  const assigneeOptions = [
    { value: '', label: '— Chưa giao —' },
    ...(assigneesByFacility[facilityId] ?? []).map((a) => ({ value: a.id, label: a.name })),
  ]
  const facilityOptions = facilities.map((f) => ({ value: f.id, label: f.name }))
  const assetItems: PickerItem[] = assetsHere.map((a) => ({
    id: a.id,
    title: `${a.code} · ${a.name}`,
    sub: a.roomId ? `Phòng ${rooms.find((r) => r.id === a.roomId)?.code ?? ''}` : 'Khu chung hoặc kho',
    tag: a.category || undefined,
  }))
  const chosenAsset = assets.find((a) => a.id === assetId)
  // Sự cố cũ: cùng tài sản trước, rồi cùng phòng, rồi cùng toà, rồi còn lại
  const rank = (i: PastIncident) =>
    assetId && i.assetId === assetId
      ? 0
      : i.roomId && roomIds.includes(i.roomId)
        ? 1
        : i.facilityId === facilityId
          ? 2
          : 3
  const pastItems: PickerItem[] = [...pastIncidents]
    .sort((a, b) => rank(a) - rank(b))
    .map((i) => ({ id: i.id, title: i.title, sub: i.place, tag: i.status }))
  const linked = relatedIds.map((id) => pastIncidents.find((i) => i.id === id)).filter((i): i is PastIncident => !!i)

  function changeFacility(id: string) {
    setFacilityId(id)
    setPlaces([])
    setAssetId('')
    setAssigneeId('')
  }
  function changePlaces(next: PlaceValue[]) {
    setPlaces(next)
    const rooms = sameRoomIds(next)
    const asset = assets.find((a) => a.id === assetId)
    // Tài sản đang ở phòng không còn trong danh sách vị trí thì bỏ chọn tài sản.
    if (asset && rooms.length && (!asset.roomId || !rooms.includes(asset.roomId))) setAssetId('')
  }
  function changeAsset(id: string) {
    setAssetId(id)
    const asset = assets.find((a) => a.id === id)
    if (asset?.roomId && !roomIds.includes(asset.roomId)) setPlaces((p) => [...p, { roomId: asset.roomId!, area: '' }])
  }
  return (
    <form
      className="grid gap-x-6 gap-y-3.5 text-sm md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        setError(null)
        start(async () => {
          const r = await createIncidentAction({
            facilityId,
            places: places.map((p) => ({ roomId: p.roomId || null, area: p.area })),
            assetId: assetId || undefined,
            relatedIds,
            contactIds,
            title: String(f.get('title')),
            description: String(f.get('description') ?? ''),
            priority,
            reportedOn: reportedOn || undefined,
            assigneeId: assigneeId || null,
          })
          if (!r.ok) {
            setError(r.error)
            return
          }
          const id = r.data.id
          // Sự cố đã tạo xong rồi mới tải ảnh; ảnh lỗi không làm mất sự cố, chỉ báo để thêm lại ở trang chi tiết.
          let failed = 0
          for (const photo of photos) {
            try {
              await uploadOne(photo, 'incident_photo', id)
            } catch {
              failed += 1
            }
          }
          const view = { label: 'Xem', onClick: () => router.push(`/incidents/${id}`) }
          if (failed > 0) {
            toast.warning('Đã báo sự cố', {
              description: `${failed}/${photos.length} ảnh chưa tải lên được, thêm lại ở trang chi tiết.`,
              action: view,
            })
          } else {
            toast.success('Đã báo sự cố', {
              description: photos.length ? `Đã đính ${photos.length} ảnh.` : 'Thêm ảnh ở trang chi tiết nếu cần.',
              action: view,
            })
          }
          // Không tải lại trang: popup thì đóng về danh sách, trang đầy đủ thì về danh sách; danh sách tự cập nhật
          if (inModal) router.back()
          else router.push('/incidents')
          router.refresh()
        })
      }}
    >
      <div className="grid content-start gap-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="inc-facility" className="text-[13px] font-medium">
            Toà
          </Label>
          <OptionSelect id="inc-facility" value={facilityId} onValueChange={changeFacility} options={facilityOptions} />
        </div>
        <IncidentPlacesField
          key={facilityId}
          id="inc-room"
          areas={facilities.find((f) => f.id === facilityId)?.commonLocations}
          rooms={roomsOfFacility}
          value={places}
          onChange={changePlaces}
        />
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="inc-asset" className="text-[13px] font-medium">
              Tài sản liên quan (tuỳ chọn)
            </Label>
            <span className="text-xs text-muted-foreground">Chỉ chọn nếu cần ghi vào lịch sử sửa chữa của tài sản</span>
          </div>
          <div className="flex gap-1.5">
            <Button
              id="inc-asset"
              type="button"
              variant="outline"
              className="min-w-0 flex-1 justify-start font-normal"
              aria-haspopup="dialog"
              onClick={() => setPickingAsset(true)}
            >
              <span className="truncate">
                {chosenAsset ? `${chosenAsset.code} · ${chosenAsset.name}` : 'Không gắn tài sản (sự cố chung / phòng)'}
              </span>
            </Button>
            {chosenAsset && <RowRemoveButton label="Bỏ tài sản đã chọn" onClick={() => changeAsset('')} />}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inc-title" className="text-[13px] font-medium">
            Tiêu đề
          </Label>
          <Input id="inc-title" name="title" required onChange={(e) => setTitleText(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inc-desc" className="text-[13px] font-medium">
            Mô tả
          </Label>
          <Textarea id="inc-desc" name="description" rows={3} onChange={(e) => setDescText(e.target.value)} />
        </div>
      </div>
      <div className="grid content-start gap-3.5">
        <IncidentPhotoField files={photos} onChange={setPhotos} disabled={pending} />
        <HandlerSuggestions
          title={titleText}
          description={descText}
          staffIds={(assigneesByFacility[facilityId] ?? []).map((a) => a.id)}
          contactIds={(contactOptions ?? []).map((c) => c.id)}
          chosenStaffId={assigneeId}
          chosenContactIds={contactIds}
          onPickStaff={(id) => {
            setKind('staff')
            setAssigneeId(id)
            setContactIds([])
          }}
          onPickContact={(id) => {
            setKind('external')
            setAssigneeId('')
            setContactIds((c) => [...c, id])
          }}
        />
        <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="inc-priority" className="text-[13px] font-medium">
              Mức độ
            </Label>
            <Select value={priority} onValueChange={(v) => v && setPriority(String(v))} items={PRIORITY_OPTIONS}>
              <SelectTrigger id="inc-priority" aria-label="Mức độ" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DateField
            id="inc-reported-on"
            label="Ngày báo"
            value={reportedOn}
            onValueChange={setReportedOn}
            startYear={new Date().getFullYear() - 3}
            endYear={new Date().getFullYear()}
            maxDate={todayVN()}
            required
          />
        </div>
        <HandlerKindField
          kind={kind}
          onKindChange={(k) => {
            setKind(k)
            if (k === 'external') setAssigneeId('')
            else setContactIds([])
          }}
          allowExternal={!!contactOptions}
          staff={
            <Select
              value={assigneeId}
              onValueChange={(v) => setAssigneeId(v == null ? '' : String(v))}
              items={assigneeOptions}
            >
              <SelectTrigger id="inc-assignee" aria-label="Nhân viên xử lý" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assigneeOptions.map((o) => (
                  <SelectItem key={o.value || '__none__'} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
          external={
            <ContactField
              options={contactOptions ?? []}
              value={contactIds}
              onChange={setContactIds}
              facilities={facilities}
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
              aria-haspopup="dialog"
              onClick={() => setPickingLinks(true)}
            >
              {linked.length ? 'Sửa danh sách' : 'Gắn sự cố cũ'}
            </Button>
          </div>
          {linked.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Chưa gắn. Gắn sự cố đã xảy ra ở cùng phòng hoặc tài sản để người xử lý xem lại cách đã làm.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {linked.map((i) => (
                <li
                  key={i.id}
                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-border/70 py-0.5 pl-2.5 pr-0.5"
                >
                  <IncidentPeek id={i.id} title={i.title} className="truncate text-left text-sm underline" />
                  <RowRemoveButton
                    label={`Bỏ ${i.title}`}
                    onClick={() => setRelatedIds((cur) => cur.filter((x) => x !== i.id))}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-destructive md:col-span-2">{error}</p>}
      <div className="flex justify-end pt-1 md:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending && photos.length > 0 ? 'Đang tải ảnh…' : 'Báo sự cố'}
        </Button>
      </div>
      {pickingAsset && (
        <PickerDialog
          open
          onOpenChange={(o) => !o && setPickingAsset(false)}
          title="Chọn tài sản"
          description={
            roomIds.length
              ? 'Đang lọc theo các phòng đã chọn.'
              : 'Đang lọc theo toà đã chọn. Chọn phòng ở trên để thu hẹp.'
          }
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
    </form>
  )
}
