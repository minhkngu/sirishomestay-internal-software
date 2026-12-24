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
import { Input } from '@/components/ui/input'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import type { CustomerPick } from '@/modules/tenants'
import { CustomerPicker } from '@/modules/tenants/ui'
import type { GuestCreditSource } from '../../domain/constants'
import { createGuestCreditAction } from '../../server/cash-fund/actions'

export function GuestCreditDialog({
  open,
  onOpenChange,
  facilities,
  canPickCustomer,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  facilities: { id: string; code: string; name: string }[]
  canPickCustomer: boolean
}) {
  const { pending, error, ok, run } = useRun()
  const [customer, setCustomer] = useState<CustomerPick | null>(null)
  const [guestName, setGuestName] = useState('')
  const [guestContact, setGuestContact] = useState('')
  const [source, setSource] = useState<GuestCreditSource>('bank_transfer')
  const [amount, setAmount] = useState('')
  const [occurredOn, setOccurredOn] = useState(() => todayVN())
  const [note, setNote] = useState('')

  const name = customer?.displayName ?? guestName.trim()

  function handleSubmit() {
    if (!name) return
    const parsed = Number(amount)
    run(async () => {
      const res = await createGuestCreditAction({
        tenantId: customer?.id ?? null,
        guestName: name,
        // Để trống thì máy chủ lấy cách liên hệ từ hồ sơ khách đã chọn.
        guestContact,
        source,
        originalAmount: Number.isFinite(parsed) ? parsed : 0,
        occurredOn,
        note,
      })
      if (res.ok) onOpenChange(false)
      return res
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Ghi nhận tiền dư của khách</DialogTitle>
          <DialogDescription>
            Chọn khách trong danh bạ hoặc nhập tên. Không cộng vào tồn quỹ tiền mặt.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Nguồn tiền dư</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={source === 'bank_transfer' ? 'default' : 'outline'}
                onClick={() => setSource('bank_transfer')}
              >
                Chuyển khoản dư
              </Button>
              <Button
                type="button"
                size="sm"
                variant={source === 'cash_change' ? 'default' : 'outline'}
                onClick={() => setSource('cash_change')}
              >
                Tiền mặt gửi giữ lại
              </Button>
            </div>
          </div>

          {canPickCustomer && (
            <div className="space-y-1.5">
              <Label>Khách trong danh bạ (tuỳ chọn)</Label>
              <CustomerPicker purpose="stay" facilityId={facilities[0]?.id} value={customer} onChange={setCustomer} />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!customer && (
              <div className="space-y-1.5">
                <Label htmlFor="credit-name">Tên khách</Label>
                <Input id="credit-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="credit-contact">Liên hệ (tuỳ chọn)</Label>
              <Input id="credit-contact" value={guestContact} onChange={(e) => setGuestContact(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="credit-amount">Số tiền dư (VND)</Label>
              <MoneyInput id="credit-amount" placeholder="0" value={amount} onValueChange={setAmount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="credit-date">Ngày phát sinh</Label>
              <DateField id="credit-date" value={occurredOn} onValueChange={setOccurredOn} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="credit-note">Ghi chú</Label>
            <Textarea
              id="credit-note"
              rows={2}
              placeholder="Ví dụ: Khách chuyển dư 300k, dặn trừ lần ở sau"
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
          <Button type="button" disabled={pending || !name} onClick={handleSubmit}>
            Lưu tiền dư
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
