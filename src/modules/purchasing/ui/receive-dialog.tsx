'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { receivePurchaseAction } from '../server/purchases/actions'

export function ReceiveDialog({
  assetId,
  assetLabel,
  remaining,
  open,
  onOpenChange,
  onDone,
}: {
  assetId: string
  assetLabel: string
  remaining: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const [date, setDate] = useState(todayVN())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const submit = () =>
    start(async () => {
      const r = await receivePurchaseAction({ assetId, receivedOn: date, note })
      if (!r.ok) return void setError(r.error)
      toast.success('Đã nhập kho')
      onOpenChange(false)
      onDone()
    })
  return (
    <FormDialog title="Nhận hàng" description={assetLabel} open={open} onOpenChange={onOpenChange} size="sm">
      <div className="space-y-4">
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
