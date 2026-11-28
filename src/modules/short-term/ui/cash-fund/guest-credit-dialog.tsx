'use client'

import { useState } from 'react'
import Link from 'next/link'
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
import type { GuestCreditSource } from '../../domain/constants'
import { createGuestCreditAction } from '../../server/cash-fund/actions'
import type { ActiveStayForHousekeeping } from '../../server/housekeeping/service'

type FacilityOpt = { id: string; code: string; name: string }

export function GuestCreditDialog({
  open,
  onOpenChange,
  facilities,
  stays,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  facilities: FacilityOpt[]
  stays: ActiveStayForHousekeeping[]
}) {
  const { pending, error, ok, run } = useRun()
  const [facilityId, setFacilityId] = useState<string>(() => facilities[0]?.id ?? '')
  const [stayId, setStayId] = useState<string>(() => stays[0]?.id ?? '')
  const [source, setSource] = useState<GuestCreditSource>('bank_transfer')
  const [amount, setAmount] = useState('')
  const [occurredOn, setOccurredOn] = useState(() => todayVN())
  const [note, setNote] = useState('')

  const availableStays = stays.filter((s) => s.facilityId === null || s.facilityId === facilityId)
  const effectiveStay = availableStays.find((s) => s.id === stayId) ?? availableStays[0] ?? null

  const facilityItems = facilities.map((f) => ({ value: f.id, label: `${f.code} — ${f.name}` }))
  const stayItems = availableStays.map((s) => ({
    value: s.id,
    label: `${s.guestName}${s.guestContact ? ` · ${s.guestContact}` : ''}`,
  }))

  function handleSubmit() {
    if (!effectiveStay) return
    const parsed = Number(amount)
    run(async () => {
      const res = await createGuestCreditAction({
        facilityId,
        stayId: effectiveStay.id,
        guestName: effectiveStay.guestName,
        guestContact: effectiveStay.guestContact,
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ghi nhận tiền dư của khách</DialogTitle>
          <DialogDescription>
            Chọn khách từ danh sách Khách ngắn hạn. Không cộng vào tồn quỹ tiền mặt.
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

          <div className="space-y-1.5">
            <Label htmlFor="credit-facility">Toà / cơ sở</Label>
            <Select value={facilityId} onValueChange={(v) => v && setFacilityId(v)} items={facilityItems}>
              <SelectTrigger id="credit-facility" className="w-full">
                <SelectValue placeholder="Chọn toà" />
              </SelectTrigger>
              <SelectContent>
                {facilityItems.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="credit-stay">Khách ngắn hạn</Label>
              <Link href="/short-term-guests/new" className="text-xs text-primary hover:underline">
                + Thêm ở Khách ngắn hạn
              </Link>
            </div>
            {stayItems.length === 0 ? (
              <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                Chưa có khách nào trong danh sách Khách ngắn hạn. Vui lòng thêm khách ở mục Khách ngắn hạn trước.
              </p>
            ) : (
              <Select value={effectiveStay?.id ?? ''} onValueChange={(v) => v && setStayId(v)} items={stayItems}>
                <SelectTrigger id="credit-stay" className="w-full">
                  <SelectValue placeholder="Chọn khách ngắn hạn" />
                </SelectTrigger>
                <SelectContent>
                  {stayItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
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
          <Button type="button" disabled={pending || !effectiveStay} onClick={handleSubmit}>
            Lưu tiền dư
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
