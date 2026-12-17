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
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { ReimbursementMethod } from '../../domain/constants'
import { reimburseStaffAdvanceAction, reimburseStaffAdvancesAction } from '../../server/cash-fund/actions'
import type { CashTransactionItem } from '../../server/cash-fund/service'

export function ReimburseDialog({
  open,
  onOpenChange,
  advances,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Các khoản ứng chưa hoàn của cùng một người; một khoản hoặc cả lượt. */
  advances: CashTransactionItem[]
}) {
  const { pending, error, ok, run } = useRun()
  const [method, setMethod] = useState<ReimbursementMethod>('external')
  const [reimbursedOn, setReimbursedOn] = useState(() => todayVN())
  const [reimbursementNote, setReimbursementNote] = useState('')

  const advance = advances[0]
  if (!advance) return null
  const total = advances.reduce((sum, a) => sum + a.amount, 0)

  function handleSubmit() {
    run(async () => {
      const input = { reimbursementMethod: method, reimbursedOn, reimbursementNote }
      const res =
        advances.length > 1
          ? await reimburseStaffAdvancesAction({ ...input, ids: advances.map((a) => a.id) })
          : await reimburseStaffAdvanceAction(advances[0].id, input)
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Hoàn tiền nhân viên ứng</DialogTitle>
          <DialogDescription>
            Hoàn <strong>{formatVND(total)}đ</strong> cho <strong>{advance.advancedByName ?? 'nhân viên'}</strong>
            {advances.length > 1
              ? ` (${advances.length} khoản)`
              : advance.categoryName
                ? ` (${advance.categoryName})`
                : ''}
            .
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Hình thức hoàn tiền</legend>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input
                type="radio"
                className="mt-0.5"
                checked={method === 'external'}
                onChange={() => setMethod('external')}
              />
              <div>
                <div className="font-medium">Hoàn ngoài quỹ / chuyển khoản</div>
                <div className="text-xs text-muted-foreground">Không trừ vào số dư quỹ tiền mặt.</div>
              </div>
            </label>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input
                type="radio"
                className="mt-0.5"
                checked={method === 'cash_fund'}
                onChange={() => setMethod('cash_fund')}
              />
              <div>
                <div className="font-medium">Hoàn từ quỹ tiền mặt</div>
                <div className="text-xs text-muted-foreground">Trừ trực tiếp {formatVND(total)}đ vào tồn quỹ.</div>
              </div>
            </label>
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor="reimburse-date">Ngày hoàn</Label>
            <DateField id="reimburse-date" value={reimbursedOn} onValueChange={setReimbursedOn} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reimburse-note">Ghi chú hoàn tiền</Label>
            <Textarea
              id="reimburse-note"
              rows={2}
              placeholder="Ví dụ: Đã chuyển khoản VCB"
              value={reimbursementNote}
              onChange={(e) => setReimbursementNote(e.target.value)}
            />
          </div>

          <Msg error={error} ok={ok} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending} onClick={handleSubmit}>
            Xác nhận đã hoàn
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
