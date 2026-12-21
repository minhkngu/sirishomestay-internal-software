'use client'

import { useState } from 'react'
import { DateField } from '@/components/date-field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { updateGuestCreditAction } from '../../server/cash-fund/actions'
import type { GuestCreditItem } from '../../server/cash-fund/service'

/** Sửa khoản tiền dư của khách. Khoản sinh từ tiền thối giữ nguyên số tiền và ngày. */
export function EditGuestCreditDialog({ credit, onClose }: { credit: GuestCreditItem; onClose: () => void }) {
  const { pending, error, ok, run } = useRun()
  const locked = !!credit.sourceTransactionId
  const [guestName, setGuestName] = useState(credit.guestName)
  const [guestContact, setGuestContact] = useState(credit.guestContact)
  const [amount, setAmount] = useState(String(credit.originalAmount))
  const [occurredOn, setOccurredOn] = useState(credit.occurredOn)
  const [note, setNote] = useState(credit.note)

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Sửa khoản tiền dư</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ec-name">Tên khách</Label>
              <Input id="ec-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ec-contact">Liên hệ</Label>
              <Input id="ec-contact" value={guestContact} onChange={(e) => setGuestContact(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ec-amount">Số tiền dư (VND)</Label>
              <MoneyInput id="ec-amount" disabled={locked} value={amount} onValueChange={setAmount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ec-date">Ngày phát sinh</Label>
              {locked ? (
                <Input id="ec-date" value={occurredOn} disabled readOnly />
              ) : (
                <DateField id="ec-date" value={occurredOn} onValueChange={setOccurredOn} />
              )}
            </div>
          </div>
          {locked && (
            <p className="text-xs text-muted-foreground">
              Khoản này sinh từ tiền thối của giao dịch thu tiền mặt nên số tiền và ngày không đổi ở đây.
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="ec-note">Ghi chú</Label>
            <Textarea id="ec-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Msg error={error} ok={ok} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button
            type="button"
            disabled={pending || !guestName.trim()}
            onClick={() =>
              run(async () => {
                const res = await updateGuestCreditAction(credit.id, {
                  guestName,
                  guestContact,
                  originalAmount: Number(amount) || 0,
                  occurredOn,
                  note,
                })
                if (res.ok) onClose()
                return res
              })
            }
          >
            Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
