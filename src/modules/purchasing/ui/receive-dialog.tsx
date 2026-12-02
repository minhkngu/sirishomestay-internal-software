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
import { formatVND } from '@/domain/money'
import { receivePurchaseAction } from '../server/purchases/actions'

export function ReceiveDialog({
  purchaseId,
  facilityId = null,
  facilities = [],
  assetLabel,
  trackingGroup,
  quantity,
  unit,
  remaining,
  open,
  onOpenChange,
  onDone,
}: {
  purchaseId: string
  facilityId?: string | null
  facilities?: { id: string; name: string }[]
  assetLabel: string
  trackingGroup: AssetGroup
  quantity: number
  unit: string
  remaining: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const [date, setDate] = useState(todayVN())
  const [targetFacilityId, setTargetFacilityId] = useState(facilityId ?? facilities[0]?.id ?? '')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const submit = () =>
    start(async () => {
      const r = await receivePurchaseAction({
        purchaseId,
        ...(facilityId ? {} : { facilityId: targetFacilityId }),
        receivedOn: date,
        note,
      })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã nhập kho lô hàng')
      onOpenChange(false)
      onDone()
    })
  return (
    <FormDialog title="Nhập kho lô hàng" description={assetLabel} open={open} onOpenChange={onOpenChange} size="sm">
      <div className="space-y-4">
        <p className="rounded-md bg-muted/60 px-2.5 py-2 text-xs text-foreground">
          {trackingGroup === 'stock'
            ? `Sẽ tự động cộng +${quantity} ${unit} vào kho Vật tư của cơ sở.`
            : `Sẽ tự động sinh ${quantity} tài sản riêng (gắn mã lô để phân bổ vào phòng/khu chung/kho).`}
        </p>
        {!facilityId && (
          <div className="space-y-1.5">
            <Label htmlFor="recv-facility">Cơ sở nhận hàng</Label>
            <OptionSelect
              id="recv-facility"
              value={targetFacilityId}
              onValueChange={setTargetFacilityId}
              options={facilities.map((f) => ({ value: f.id, label: f.name }))}
            />
          </div>
        )}
        <DateField id="recv-date" label="Ngày nhận" value={date} onValueChange={setDate} />
        <div className="space-y-1.5">
          <Label htmlFor="recv-note">Ghi chú</Label>
          <Input id="recv-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {remaining > 0 && (
          <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
            Còn thiếu {formatVND(remaining)}. Vẫn nhập kho được, chi tiếp sau.
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending}>
            Nhập kho
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
