'use client'

import { useState } from 'react'
import { DateField } from '@/components/date-field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { applyGuestCreditAction } from '../../server/cash-fund/actions'
import type { GuestCreditItem } from '../../server/cash-fund/service'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'

export function UseGuestCreditDialog({
  open,
  onOpenChange,
  credit,
  stays: _stays,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  credit: GuestCreditItem | null
  stays?: ActiveStayForHousekeeping[]
}) {
  void _stays
  const { pending, error, ok, run } = useRun()
  const [amount, setAmount] = useState(() => (credit ? String(credit.remainingAmount) : ''))
  const [usedOn, setUsedOn] = useState(() => todayVN())
  const [note, setNote] = useState('')

  if (!credit) return null

  function handleSubmit() {
    if (!credit) return
    const parsed = Number(amount)
    run(async () => {
      const res = await applyGuestCreditAction(credit.id, {
        kind: 'apply',
        amount: Number.isFinite(parsed) ? parsed : 0,
        usedOn,
        note,
      })
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sử dụng tiền dư của khách</DialogTitle>
          <DialogDescription>
            Khách <strong>{credit.guestName}</strong> đang còn dư <strong>{formatVND(credit.remainingAmount)}đ</strong>.
            Có thể trừ một phần hoặc toàn bộ.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="use-credit-amount">Số tiền sử dụng (VND)</Label>
              <MoneyInput id="use-credit-amount" value={amount} onValueChange={setAmount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="use-credit-date">Ngày sử dụng</Label>
              <DateField id="use-credit-date" value={usedOn} onValueChange={setUsedOn} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="use-credit-note">Ghi chú</Label>
            <Textarea
              id="use-credit-note"
              rows={2}
              placeholder="Ví dụ: Trừ tiền phòng P.201 đợt 05/12"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <Msg error={error} ok={ok} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending} onClick={handleSubmit}>
            Xác nhận sử dụng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
