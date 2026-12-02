'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { replaceAssetAction } from '../server/assets/actions'

export type ReplacementCandidate = {
  id: string
  code: string
  name: string
  brand: string
  model: string
  locationKind: string
}

export function ReplaceDialog({
  oldAsset,
  candidates,
  open,
  onOpenChange,
  onDone,
}: {
  oldAsset: { id: string; code: string; name: string }
  candidates: ReplacementCandidate[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone?: (newAssetId: string) => void
}) {
  const router = useRouter()
  const [newAssetId, setNewAssetId] = useState(candidates[0]?.id ?? '')
  const [oldStatus, setOldStatus] = useState<'broken' | 'disposed'>('broken')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const submit = () => {
    setError(null)
    start(async () => {
      const r = await replaceAssetAction(oldAsset.id, { newAssetId, oldStatus, reason })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã thay thế tài sản')
      onOpenChange(false)
      onDone?.(r.data.newAssetId)
      router.refresh()
    })
  }

  return (
    <FormDialog
      title={`Thay thế ${oldAsset.code}`}
      description={`${oldAsset.name} sẽ được đưa về kho với trạng thái mới; thiết bị thay thế sẽ vào đúng vị trí hiện tại.`}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="rep-new">Thiết bị thay thế (trong kho / chưa xếp)</Label>
          {candidates.length === 0 ? (
            <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
              Không có thiết bị dự phòng nào trong kho hoặc chưa xếp cùng cơ sở.
            </p>
          ) : (
            <OptionSelect
              id="rep-new"
              value={newAssetId}
              onValueChange={setNewAssetId}
              options={candidates.map((c) => ({
                value: c.id,
                label: [c.code, c.name, [c.brand, c.model].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
              }))}
            />
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rep-status">Trạng thái tài sản cũ</Label>
          <OptionSelect
            id="rep-status"
            value={oldStatus}
            onValueChange={(v) => setOldStatus(v as 'broken' | 'disposed')}
            options={[
              { value: 'broken', label: 'Hỏng (đưa về kho theo dõi)' },
              { value: 'disposed', label: 'Đã thanh lý' },
            ]}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rep-reason">Lý do thay thế</Label>
          <Input
            id="rep-reason"
            placeholder="Ví dụ: Hỏng block nén, thay máy mới"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button disabled={pending || !newAssetId} onClick={submit}>
            Xác nhận thay thế
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
