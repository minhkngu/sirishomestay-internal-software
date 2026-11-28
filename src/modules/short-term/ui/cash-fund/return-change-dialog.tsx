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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { ChangeReturnMethod } from '../../domain/constants'
import { returnCashChangeAction } from '../../server/cash-fund/actions'
import type { CashFundStaffItem, CashTransactionItem } from '../../server/cash-fund/service'

export function ReturnChangeDialog({
  open,
  onOpenChange,
  tx,
  staff,
  currentUserId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tx: CashTransactionItem | null
  staff: CashFundStaffItem[]
  currentUserId: string
}) {
  const { pending, error, ok, run } = useRun()
  const [method, setMethod] = useState<ChangeReturnMethod>(() =>
    tx?.fundStatus === 'in_box' ? 'from_box' : 'cash_fund',
  )
  const [returnedOn, setReturnedOn] = useState(() => todayVN())
  const [staffUserId, setStaffUserId] = useState(() => currentUserId)
  const [guestName, setGuestName] = useState(() => tx?.guestName ?? '')
  const [guestContact, setGuestContact] = useState('')

  if (!tx) return null

  const staffItems = staff.map((u) => ({ value: u.id, label: u.fullName }))

  function handleSubmit() {
    if (!tx) return
    run(async () => {
      const res = await returnCashChangeAction(tx.id, {
        method,
        returnedOn,
        staffUserId: method === 'staff_advance' ? staffUserId : null,
        guestName: method === 'guest_credit' ? guestName : undefined,
        guestContact: method === 'guest_credit' ? guestContact : undefined,
      })
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Xác nhận thối tiền thừa cho khách</DialogTitle>
          <DialogDescription>
            Thối <strong>{formatVND(tx.changeDueAmount)}đ</strong> cho giao dịch thu{' '}
            <strong>{formatVND(tx.amount)}đ</strong>
            {tx.guestName ? ` (${tx.guestName})` : ''}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Nguồn tiền thối</legend>

            {tx.fundStatus === 'in_box' && (
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
                <input
                  type="radio"
                  className="mt-0.5"
                  checked={method === 'from_box'}
                  onChange={() => setMethod('from_box')}
                />
                <div>
                  <div className="font-medium">Trừ thẳng từ tiền trong hộp & nộp quỹ</div>
                  <div className="text-xs text-muted-foreground">
                    Nộp thực thu {formatVND(tx.amount - tx.changeDueAmount)}đ vào quỹ tiền mặt.
                  </div>
                </div>
              </label>
            )}

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input
                type="radio"
                className="mt-0.5"
                checked={method === 'cash_fund'}
                onChange={() => setMethod('cash_fund')}
              />
              <div>
                <div className="font-medium">Lấy từ quỹ tiền mặt</div>
                <div className="text-xs text-muted-foreground">
                  Trừ {formatVND(tx.changeDueAmount)}đ vào tồn quỹ tiền mặt.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input
                type="radio"
                className="mt-0.5"
                checked={method === 'staff_advance'}
                onChange={() => setMethod('staff_advance')}
              />
              <div>
                <div className="font-medium">Nhân viên ứng tiền túi</div>
                <div className="text-xs text-muted-foreground">
                  Tự động tạo khoản Chờ hoàn {formatVND(tx.changeDueAmount)}đ cho nhân viên.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm">
              <input
                type="radio"
                className="mt-0.5"
                checked={method === 'guest_credit'}
                onChange={() => setMethod('guest_credit')}
              />
              <div>
                <div className="font-medium">Giữ lại cho khách dùng lần sau</div>
                <div className="text-xs text-muted-foreground">
                  Chuyển {formatVND(tx.changeDueAmount)}đ sang tab Tiền dư của khách (không trừ quỹ tiền mặt).
                </div>
              </div>
            </label>
          </fieldset>

          {method === 'guest_credit' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="change-guest-name">Tên khách</Label>
                <Input
                  id="change-guest-name"
                  placeholder="Khách lẻ"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="change-guest-contact">SĐT / Zalo (tuỳ chọn)</Label>
                <Input
                  id="change-guest-contact"
                  placeholder="090..."
                  value={guestContact}
                  onChange={(e) => setGuestContact(e.target.value)}
                />
              </div>
            </div>
          )}

          {method === 'staff_advance' && (
            <div className="space-y-1.5">
              <Label htmlFor="change-staff">Nhân viên ứng tiền thối</Label>
              <Select value={staffUserId} onValueChange={(v) => v && setStaffUserId(v)} items={staffItems}>
                <SelectTrigger id="change-staff" className="w-full">
                  <SelectValue placeholder="Chọn nhân viên" />
                </SelectTrigger>
                <SelectContent>
                  {staffItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="change-date">Ngày thối tiền</Label>
            <DateField id="change-date" value={returnedOn} onValueChange={setReturnedOn} />
          </div>

          <Msg error={error} ok={ok} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending} onClick={handleSubmit}>
            Xác nhận đã thối
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
