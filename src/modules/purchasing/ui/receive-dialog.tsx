'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AssetGroup } from '@/domain/asset-labels'
import { todayVN } from '@/domain/dates'
import { commonAreaOptions, parseLocationValue } from '@/domain/location-areas'
import { receivePurchaseAction } from '../server/purchases/actions'

export function ReceiveDialog({
  purchaseId,
  facilityId = null,
  facilities = [],
  rooms = [],
  assetLabel,
  trackingGroup,
  quantity,
  unit,
  open,
  onOpenChange,
  onDone,
}: {
  purchaseId: string
  facilityId?: string | null
  facilities?: { id: string; name: string; commonLocations?: string[] }[]
  rooms?: { id: string; code: string; facilityId: string }[]
  assetLabel: string
  trackingGroup: AssetGroup
  quantity: number
  unit: string
  remaining?: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const initialFacility = facilityId ?? facilities[0]?.id ?? ''
  const [date, setDate] = useState(todayVN())
  const [targetFacilityId, setTargetFacilityId] = useState(initialFacility)
  const [where, setWhere] = useState(initialFacility ? `warehouse:${initialFacility}` : '')
  const [locationNote, setLocationNote] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const activeFacilityId = facilityId ?? targetFacilityId
  const facRooms = rooms.filter((r) => r.facilityId === activeFacilityId)
  const areas = facilities.find((f) => f.id === activeFacilityId)?.commonLocations

  const submit = () =>
    start(async () => {
      const { kind, id, area } = parseLocationValue(where)
      const to = kind && id && kind !== 'unassigned' ? { kind: kind as 'warehouse' | 'common' | 'room', id } : undefined
      const r = await receivePurchaseAction({
        purchaseId,
        ...(facilityId ? {} : { facilityId: targetFacilityId }),
        receivedOn: date,
        to,
        locationNote: area || (kind === 'common' ? locationNote : ''),
        note,
      })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã xác nhận hàng về')
      onOpenChange(false)
      onDone()
    })

  return (
    <FormDialog
      title="Hàng đã về · Chọn toà & vị trí"
      description={assetLabel}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        <p className="rounded-md bg-muted/60 px-2.5 py-2 text-xs text-foreground">
          {trackingGroup === 'stock'
            ? `Sẽ tự động cộng +${quantity} ${unit} vào vị trí đã chọn.`
            : `Sẽ tự động sinh ${quantity} tài sản riêng và xếp vào vị trí đã chọn.`}
        </p>
        {!facilityId && (
          <div className="space-y-1.5">
            <Label htmlFor="recv-facility">Về toà nào?</Label>
            <OptionSelect
              id="recv-facility"
              value={targetFacilityId}
              onValueChange={(next) => {
                setTargetFacilityId(next)
                setWhere(`warehouse:${next}`)
              }}
              options={facilities.map((f) => ({ value: f.id, label: f.name }))}
            />
          </div>
        )}
        {activeFacilityId && (
          <div className="space-y-1.5">
            <Label htmlFor="recv-location">Vị trí nhận</Label>
            <OptionSelect
              id="recv-location"
              value={where}
              onValueChange={setWhere}
              options={[
                { value: `warehouse:${activeFacilityId}`, label: 'Kho' },
                ...commonAreaOptions(activeFacilityId, areas, 'Khu chung (Hạ tầng)'),
                ...facRooms.map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
                ...(trackingGroup !== 'stock'
                  ? [{ value: `unassigned:${activeFacilityId}`, label: 'Chưa xếp (phân bổ sau)' }]
                  : []),
              ]}
            />
          </div>
        )}
        {where.startsWith('common:') && (
          <div className="space-y-1.5">
            <Label htmlFor="recv-loc-note">Vị trí chi tiết</Label>
            <Input
              id="recv-loc-note"
              placeholder="Ví dụ: Hầm xe, Hành lang tầng 3…"
              value={locationNote}
              onChange={(e) => setLocationNote(e.target.value)}
            />
          </div>
        )}
        <DateField id="recv-date" label="Ngày hàng về" value={date} onValueChange={setDate} />
        <div className="space-y-1.5">
          <Label htmlFor="recv-note">Ghi chú</Label>
          <Input id="recv-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || (!facilityId && !targetFacilityId)}>
            Xác nhận hàng về
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
