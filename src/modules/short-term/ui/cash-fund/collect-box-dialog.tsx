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
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { collectBoxCashAction } from '../../server/cash-fund/actions'
import type { CashTransactionItem } from '../../server/cash-fund/service'

export function CollectBoxDialog({
  open,
  onOpenChange,
  tx,
  onlyCollect = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tx: CashTransactionItem | null
  /** Mở từ "Chỉ nộp quỹ": mặc định không thối khách trong lượt này. */
  onlyCollect?: boolean
}) {
  const { pending, error, ok, run } = useRun()
  const [collectedOn, setCollectedOn] = useState(() => todayVN())
  const [deductChangeFromBox, setDeductChangeFromBox] = useState(!onlyCollect)

  if (!tx) return null

  const hasPendingChange = tx.changeDueAmount > 0 && !tx.changeReturnedAt

  function handleSubmit() {
    if (!tx) return
    run(async () => {
      const res = await collectBoxCashAction(tx.id, {
        collectedOn,
        deductChangeFromBox: hasPendingChange ? deductChangeFromBox : false,
      })
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nộp tiền từ hộp vào quỹ</DialogTitle>
          <DialogDescription>
            Khoản thu <strong>{formatVND(tx.amount)}đ</strong>
            {tx.facilityCode ? ` tại ${tx.facilityCode}` : ''}
            {tx.roomCode ? ` · P.${tx.roomCode}` : ''}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="collect-date">Ngày nộp vào quỹ</Label>
            <DateField id="collect-date" value={collectedOn} onValueChange={setCollectedOn} />
          </div>

          {hasPendingChange && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={deductChangeFromBox}
                onChange={(e) => setDeductChangeFromBox(e.target.checked)}
              />
              <div>
                <div className="font-medium">Trừ luôn tiền thối {formatVND(tx.changeDueAmount)}đ từ tiền trong hộp</div>
                <div className="text-xs text-muted-foreground">
                  {deductChangeFromBox
                    ? `Nộp thực thu ${formatVND(tx.amount - tx.changeDueAmount)}đ vào quỹ và đánh dấu đã thối khách.`
                    : `Nộp đủ ${formatVND(tx.amount)}đ vào quỹ; khoản tiền thối ${formatVND(tx.changeDueAmount)}đ xử lý riêng.`}
                </div>
              </div>
            </label>
          )}

          <Msg error={error} ok={ok} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending} onClick={handleSubmit}>
            Xác nhận nộp quỹ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
