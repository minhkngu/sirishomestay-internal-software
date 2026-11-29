'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { allocatePurchaseAction } from '../server/purchases/actions'

export function AllocateDialog({
  assetId,
  assetLabel,
  facilityId,
  rooms,
  open,
  onOpenChange,
  onDone,
}: {
  assetId: string
  assetLabel: string
  facilityId: string
  rooms: { id: string; code: string; facilityId: string }[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const [kind, setKind] = useState<'warehouse' | 'common' | 'room'>('warehouse')
  const [roomId, setRoomId] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const options = rooms.filter((r) => r.facilityId === facilityId)
  const submit = () =>
    start(async () => {
      const to = kind === 'room' ? { kind, id: roomId } : { kind, id: facilityId }
      const r = await allocatePurchaseAction({ assetId, to, note })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã phân bổ')
      onOpenChange(false)
      onDone()
    })
  return (
    <FormDialog title="Phân bổ" description={assetLabel} open={open} onOpenChange={onOpenChange} size="sm">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="alloc-kind">Đặt vào</Label>
          <OptionSelect
            id="alloc-kind"
            value={kind}
            onValueChange={(v) => setKind(v as typeof kind)}
            options={[
              { value: 'warehouse', label: 'Kho' },
              { value: 'common', label: 'Khu chung' },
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
        <div className="space-y-1.5">
          <Label htmlFor="alloc-note">Ghi chú</Label>
          <Input
            id="alloc-note"
            placeholder="Ví dụ: đã dùng từ trước"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || (kind === 'room' && !roomId)}>
            Phân bổ
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
