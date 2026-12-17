'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { commonAreaOptions, parseLocationValue } from '@/domain/location-areas'
import type { AssetGroup } from '@/domain/asset-labels'
import { allocatePurchaseAssetsAction } from '../server/purchases/actions'

export function AllocateDialog({
  purchaseId,
  assetLabel,
  trackingGroup,
  unassignedAssets,
  facilityId,
  rooms,
  areas = [],
  open,
  onOpenChange,
  onDone,
}: {
  purchaseId: string
  assetLabel: string
  trackingGroup: AssetGroup
  unassignedAssets: { id: string; code: string; name: string }[]
  facilityId: string
  rooms: { id: string; code: string; facilityId: string }[]
  /** Vị trí khu chung đã khai của cơ sở. */
  areas?: string[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const [place, setPlace] = useState('warehouse')
  const { kind, area } = parseLocationValue(place)
  void trackingGroup
  const [roomId, setRoomId] = useState('')
  const [locationNote, setLocationNote] = useState('')
  const [note, setNote] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>(unassignedAssets.map((a) => a.id))
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const options = rooms.filter((r) => r.facilityId === facilityId)

  const toggle = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const submit = () =>
    start(async () => {
      const to = { kind: kind as 'warehouse' | 'common' | 'room', id: kind === 'room' ? roomId : facilityId }
      const r = await allocatePurchaseAssetsAction({
        purchaseId,
        assetIds: selectedIds,
        to,
        locationNote: area || (kind === 'common' ? locationNote : ''),
        note,
      })
      if (!r.ok) return void setError(r.error)
      toast.success(`Đã phân bổ ${selectedIds.length} món`)
      onOpenChange(false)
      onDone()
    })

  return (
    <FormDialog
      title="Phân bổ tài sản trong lô"
      description={assetLabel}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        {unassignedAssets.length > 1 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[13px] font-medium">
              <span>
                Chọn tài sản ({selectedIds.length}/{unassignedAssets.length})
              </span>
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === unassignedAssets.length ? [] : unassignedAssets.map((a) => a.id),
                  )
                }
              >
                {selectedIds.length === unassignedAssets.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
              </button>
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border/70 p-2">
              {unassignedAssets.map((a) => (
                <label key={a.id} className="flex cursor-pointer items-center gap-2 text-xs">
                  <input type="checkbox" checked={selectedIds.includes(a.id)} onChange={() => toggle(a.id)} />
                  <span className="font-medium">{a.code}</span>
                  <span className="truncate text-muted-foreground">{a.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="alloc-kind">Đặt vào</Label>
          <OptionSelect
            id="alloc-kind"
            value={place}
            onValueChange={setPlace}
            options={[
              { value: 'warehouse', label: 'Kho' },
              ...commonAreaOptions(facilityId, areas, 'Khu chung (Hạ tầng)'),
              { value: 'room', label: 'Phòng' },
            ]}
          />
        </div>
        {kind === 'room' && (
          <div className="space-y-1.5">
            <Label htmlFor="alloc-room">Phòng</Label>
            <OptionSelect
              id="alloc-room"
              value={roomId}
              onValueChange={setRoomId}
              placeholder="Chọn phòng"
              options={options.map((r) => ({ value: r.id, label: `Phòng ${r.code}` }))}
            />
          </div>
        )}
        {place.startsWith('common:') && (
          <div className="space-y-1.5">
            <Label htmlFor="alloc-loc-note">Vị trí chi tiết (tuỳ chọn)</Label>
            <Input
              id="alloc-loc-note"
              placeholder="Ví dụ: Hầm xe, Hành lang tầng 3"
              value={locationNote}
              onChange={(e) => setLocationNote(e.target.value)}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="alloc-note">Ghi chú</Label>
          <Input
            id="alloc-note"
            placeholder="Ví dụ: lắp đặt đợt 1"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || selectedIds.length === 0 || (kind === 'room' && !roomId)}>
            Phân bổ ({selectedIds.length})
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
