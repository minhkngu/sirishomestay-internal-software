'use client'

import { useState } from 'react'
import { toast } from 'sonner'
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
import { formatVND } from '@/domain/money'
import { reportCashFundShiftAction } from '../../server/cash-fund/actions'

/** Cuối ca: nhân viên nhập tiền đếm trong két, app so với tồn quỹ theo sổ rồi gửi vào nhóm Telegram. */
export function ShiftReportDialog({
  open,
  onOpenChange,
  bookBalance,
  inBoxTotal,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  bookBalance: number
  inBoxTotal: number
}) {
  const { pending, error, run } = useRun()
  const [drawerCash, setDrawerCash] = useState('')
  const [note, setNote] = useState('')

  const counted = drawerCash === '' ? null : Number(drawerCash)
  const diff = counted === null ? null : counted - bookBalance

  function handleSubmit() {
    if (counted === null) return
    run(async () => {
      const res = await reportCashFundShiftAction({ drawerCash: counted, note: note.trim() || undefined })
      if (!res.ok) return res
      toast.success(`Đã gửi báo quỹ cuối ca tới ${res.data.sent} nhóm Telegram`)
      setDrawerCash('')
      setNote('')
      onOpenChange(false)
      return res
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Báo quỹ cuối ca</DialogTitle>
          <DialogDescription>
            Nhập số tiền đếm được trong két, app so với sổ quỹ rồi gửi vào nhóm Telegram.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm">
            <p className="flex justify-between gap-3">
              <span className="text-muted-foreground">Tồn quỹ theo sổ</span>
              <strong className="tabular-nums">{formatVND(bookBalance)}đ</strong>
            </p>
            {inBoxTotal > 0 && (
              <p className="flex justify-between gap-3">
                <span className="text-muted-foreground">Tiền trong hộp (chưa nộp quỹ)</span>
                <span className="tabular-nums">{formatVND(inBoxTotal)}đ</span>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="shift-drawer-cash">Tiền trong két (đếm thực tế, VND)</Label>
            <MoneyInput
              id="shift-drawer-cash"
              placeholder="0"
              value={drawerCash}
              onValueChange={setDrawerCash}
              autoFocus
            />
            {diff !== null && (
              <p
                className={`text-xs font-medium ${diff === 0 ? 'text-emerald-700' : diff > 0 ? 'text-amber-700' : 'text-destructive'}`}
              >
                {diff === 0
                  ? 'Khớp sổ quỹ'
                  : diff > 0
                    ? `Thừa so với sổ ${formatVND(diff)}đ`
                    : `Thiếu so với sổ ${formatVND(-diff)}đ`}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="shift-note">Ghi chú (tuỳ chọn)</Label>
            <Textarea
              id="shift-note"
              rows={2}
              maxLength={300}
              placeholder="Ví dụ: Đã khoá két, giao ca cho Hân"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <Msg error={error} ok={null} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending || counted === null} onClick={handleSubmit}>
            Gửi vào nhóm Telegram
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
