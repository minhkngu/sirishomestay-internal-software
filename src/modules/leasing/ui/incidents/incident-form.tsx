'use client'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { createIncidentAction } from '../../server/incidents/actions'

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Thấp' },
  { value: 'normal', label: 'Bình thường' },
  { value: 'high', label: 'Cao' },
]

type Place = { id: string; name: string }
type RoomOption = { id: string; code: string; facilityId: string }
type AssetOption = { id: string; code: string; name: string; facilityId: string; roomId: string | null }

export function IncidentForm({
  facilities,
  rooms,
  assets,
  assigneesByFacility,
  initial,
}: {
  facilities: Place[]
  rooms: RoomOption[]
  assets: AssetOption[]
  assigneesByFacility: Record<string, { id: string; name: string }[]>
  initial: { facilityId?: string; roomId?: string; assetId?: string }
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [priority, setPriority] = useState('normal')
  const [facilityId, setFacilityId] = useState(initial.facilityId ?? facilities[0]?.id ?? '')
  const [roomId, setRoomId] = useState(initial.roomId ?? '')
  const [assetId, setAssetId] = useState(initial.assetId ?? '')
  const [assigneeId, setAssigneeId] = useState('')

  const roomsOfFacility = rooms.filter((r) => r.facilityId === facilityId)
  // Tài sản của toà; đã chọn phòng thì chỉ hiện tài sản đang ở phòng đó
  const assetsHere = assets.filter((a) => a.facilityId === facilityId && (!roomId || a.roomId === roomId))
  const assigneeOptions = [
    { value: '', label: '— Chưa giao —' },
    ...(assigneesByFacility[facilityId] ?? []).map((a) => ({ value: a.id, label: a.name })),
  ]
  const facilityOptions = facilities.map((f) => ({ value: f.id, label: f.name }))
  const roomOptions = [
    { value: '', label: 'Khu chung (không gắn phòng)' },
    ...roomsOfFacility.map((r) => ({ value: r.id, label: `Phòng ${r.code}` })),
  ]
  const assetOptions = [
    { value: '', label: 'Không gắn tài sản' },
    ...assetsHere.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
  ]

  function changeFacility(id: string) {
    setFacilityId(id)
    setRoomId('')
    setAssetId('')
    setAssigneeId('')
  }
  function changeRoom(id: string) {
    setRoomId(id)
    const asset = assets.find((a) => a.id === assetId)
    if (asset && id && asset.roomId !== id) setAssetId('')
  }
  function changeAsset(id: string) {
    setAssetId(id)
    const asset = assets.find((a) => a.id === id)
    if (asset?.roomId) setRoomId(asset.roomId)
  }
  return (
    <form
      className="grid max-w-2xl gap-3.5 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        setError(null)
        start(async () => {
          const r = await createIncidentAction({
            facilityId,
            roomId: roomId || undefined,
            assetId: assetId || undefined,
            title: String(f.get('title')),
            description: String(f.get('description') ?? ''),
            priority,
            assigneeId: assigneeId || null,
          })
          if (!r.ok) {
            setError(r.error)
            return
          }
          toast.success('Đã báo sự cố — thêm ảnh ở trang chi tiết')
          router.push(`/incidents/${r.data.id}`)
        })
      }}
    >
      <fieldset className="grid gap-3 rounded-xl border border-border/70 p-3 sm:grid-cols-3">
        <legend className="px-1 text-[13px] font-medium">Vị trí sự cố</legend>
        <div className="space-y-1.5">
          <Label htmlFor="inc-facility" className="text-[13px] font-medium">
            Toà
          </Label>
          <OptionSelect id="inc-facility" value={facilityId} onValueChange={changeFacility} options={facilityOptions} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inc-room" className="text-[13px] font-medium">
            Phòng
          </Label>
          <OptionSelect id="inc-room" value={roomId} onValueChange={changeRoom} options={roomOptions} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inc-asset" className="text-[13px] font-medium">
            Tài sản
          </Label>
          <OptionSelect id="inc-asset" value={assetId} onValueChange={changeAsset} options={assetOptions} />
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="inc-title" className="text-[13px] font-medium">
          Tiêu đề
        </Label>
        <Input id="inc-title" name="title" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="inc-desc" className="text-[13px] font-medium">
          Mô tả
        </Label>
        <Textarea id="inc-desc" name="description" rows={3} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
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
        <div className="space-y-1.5">
          <Label htmlFor="inc-assignee" className="text-[13px] font-medium">
            Người xử lý
          </Label>
          <Select
            value={assigneeId}
            onValueChange={(v) => setAssigneeId(v == null ? '' : String(v))}
            items={assigneeOptions}
          >
            <SelectTrigger id="inc-assignee" aria-label="Người xử lý" className="h-9 w-full">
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
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end pt-1">
        <Button type="submit" disabled={pending}>
          Báo sự cố
        </Button>
      </div>
    </form>
  )
}
