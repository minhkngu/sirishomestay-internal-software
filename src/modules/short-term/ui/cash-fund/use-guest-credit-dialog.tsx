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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { GuestCreditUsageKind } from '../../domain/constants'
import { applyGuestCreditAction } from '../../server/cash-fund/actions'
import type { GuestCreditItem } from '../../server/cash-fund/service'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'

export function UseGuestCreditDialog({
  open,
  onOpenChange,
  credit,
  stays,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  credit: GuestCreditItem | null
  stays: ActiveStayForHousekeeping[]
}) {
  const { pending, error, ok, run } = useRun()
  const [kind, setKind] = useState<GuestCreditUsageKind>('apply')
  const [amount, setAmount] = useState(() => (credit ? String(credit.remainingAmount) : ''))
  const [usedOn, setUsedOn] = useState(() => todayVN())
  const [stayId, setStayId] = useState('')
  const [note, setNote] = useState('')

  if (!credit) return null

  const facilityStays = stays.filter(
    (s) => credit.facilityId === null || s.facilityId === null || s.facilityId === credit.facilityId,
  )
  const stayItems = [
    { value: '__none__', label: 'Không gắn hồ sơ khách' },
    ...facilityStays.map((s) => ({
      value: s.id,
      label: `${s.guestName}${s.guestContact ? ` · ${s.guestContact}` : ''}`,
    })),
  ]

  function handleSubmit() {
    if (!credit) return
    const parsed = Number(amount)
    run(async () => {
      const res = await applyGuestCreditAction(credit.id, {
        kind,
        amount: Number.isFinite(parsed) ? parsed : 0,
        usedOn,
        stayId: stayId || null,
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
          <DialogTitle>Sử dụng / Hoàn tiền dư của khách</DialogTitle>
          <DialogDescription>
            Khách <strong>{credit.guestName}</strong> đang còn dư <strong>{formatVND(credit.remainingAmount)}đ</strong>.
            Có thể trừ một phần hoặc toàn bộ.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Hình thức xử lý</legend>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input type="radio" className="mt-0.5" checked={kind === 'apply'} onChange={() => setKind('apply')} />
              <div>
                <div className="font-medium">Khách sử dụng cho lần sau</div>
                <div className="text-xs text-muted-foreground">
                  Trừ vào số dư của khách, không ảnh hưởng quỹ tiền mặt.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input
                type="radio"
                className="mt-0.5"
                checked={kind === 'refund_transfer'}
                onChange={() => setKind('refund_transfer')}
              />
              <div>
                <div className="font-medium">Hoàn lại qua chuyển khoản</div>
                <div className="text-xs text-muted-foreground">Không trừ vào quỹ tiền mặt.</div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input
                type="radio"
                className="mt-0.5"
                checked={kind === 'refund_cash'}
                onChange={() => setKind('refund_cash')}
              />
              <div>
                <div className="font-medium">Hoàn tiền mặt từ quỹ</div>
                <div className="text-xs text-muted-foreground">Tự động tạo phiếu chi trừ vào tồn quỹ tiền mặt.</div>
              </div>
            </label>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="use-credit-amount">Số tiền (VND)</Label>
              <MoneyInput id="use-credit-amount" value={amount} onValueChange={setAmount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="use-credit-date">Ngày thực hiện</Label>
              <DateField id="use-credit-date" value={usedOn} onValueChange={setUsedOn} />
            </div>
          </div>

          {facilityStays.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="use-credit-stay">Áp dụng cho lượt lưu trú (tuỳ chọn)</Label>
              <Select
                value={stayId || '__none__'}
                onValueChange={(v) => v && setStayId(v === '__none__' ? '' : v)}
                items={stayItems}
              >
                <SelectTrigger id="use-credit-stay" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {stayItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="use-credit-note">Ghi chú</Label>
            <Textarea
              id="use-credit-note"
              rows={2}
              placeholder="Ví dụ: Trừ tiền phòng P.201"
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
            Xác nhận
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
