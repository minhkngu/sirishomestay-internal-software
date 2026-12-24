'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { formatVND } from '@/domain/money'
import { adjustPaymentLineAction } from '../actions'

type Target = {
  id: string
  revision: number
  /** Không có là chỉnh tổng của phiếu chỉ có tổng. */
  index?: number
  title: string
  amount: number
}

/** Người duyệt, người chi chỉnh giá một khoản (hoặc tổng của phiếu chỉ có tổng); bắt buộc lý do. */
export function AdjustDialog({ target, onClose }: { target: Target | null; onClose: () => void }) {
  return (
    <FormDialog title="Điều chỉnh giá" size="sm" open={!!target} onOpenChange={(o) => !o && onClose()}>
      {target && <AdjustForm target={target} onClose={onClose} />}
    </FormDialog>
  )
}

function AdjustForm({ target, onClose }: { target: Target; onClose: () => void }) {
  const router = useRouter()
  const [amount, setAmount] = useState(String(target.amount))
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()

  const submit = () =>
    start(async () => {
      setError('')
      const { id, revision, index } = target
      const result = await adjustPaymentLineAction({
        id,
        revision,
        ...(index === undefined ? {} : { index }),
        amount: Number(amount),
        reason,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success('Đã điều chỉnh giá')
      onClose()
      router.refresh()
    })

  return (
    <div className="space-y-4">
      <p className="text-[13px]">
        {target.title}
        <span className="block text-muted-foreground tabular-nums">Đang là {formatVND(target.amount)} ₫</span>
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="adjust-amount">Số tiền mới</Label>
        <MoneyInput id="adjust-amount" value={amount} onValueChange={setAmount} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="adjust-reason">Lý do điều chỉnh</Label>
        <Textarea id="adjust-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button disabled={pending || !amount || !reason.trim()} onClick={submit}>
          {pending ? 'Đang lưu…' : 'Lưu giá mới'}
        </Button>
      </div>
    </div>
  )
}
