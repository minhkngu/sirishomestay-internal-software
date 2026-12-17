'use client'

import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import { splitStaffRef } from '@/modules/short-term/ui'
import {
  listPurchaseAdvancersAction,
  recordPurchasePaymentAction,
  spendOnPurchaseAction,
  updatePurchaseSpendAction,
} from '../server/purchases/actions'

export type SpendEdit = {
  txId: string
  purchaseKind: 'deposit' | 'payment'
  amount: number
  occurredOn: string
  note: string
}

type Source = 'direct' | 'cash' | 'advance'

/** Chi tiền cho một lô mua hàng: cọc hoặc thanh toán; từ Quỹ tiền mặt, ngoài quỹ hoặc nhân viên ứng. Có `edit` thì sửa khoản đã chi. */
export function SpendDialog({
  purchaseId,
  assetLabel,
  facilityName,
  remaining,
  received,
  defaultSource = 'cash',
  edit,
  open,
  onOpenChange,
  onDone,
}: {
  purchaseId: string
  assetLabel: string
  facilityName: string
  remaining: number
  received: boolean
  defaultSource?: 'cash' | 'direct'
  edit?: SpendEdit
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const [source, setSource] = useState<Source>(edit ? 'cash' : defaultSource)
  const [staff, setStaff] = useState<{ value: string; label: string }[] | null>(null)
  const [advancer, setAdvancer] = useState('')
  const [kind, setKind] = useState<'deposit' | 'payment'>(edit?.purchaseKind ?? (received ? 'payment' : 'deposit'))
  const [amount, setAmount] = useState(edit ? String(edit.amount) : '')
  const [date, setDate] = useState(edit?.occurredOn ?? todayVN())
  const [note, setNote] = useState(edit?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const value = Number(amount || 0)
  const over = !edit && remaining > 0 && value > remaining
  const advancing = !edit && source === 'advance'

  useEffect(() => {
    if (!advancing || staff) return
    void listPurchaseAdvancersAction().then((r) => {
      if (!r.ok) return setError(r.error)
      setStaff(r.data.map((s) => ({ value: s.id, label: s.fullName })))
    })
  }, [advancing, staff])

  const submit = () =>
    start(async () => {
      const input = { purchaseKind: kind, amount: value, occurredOn: date, note }
      const who = splitStaffRef(advancer)
      const r = edit
        ? await updatePurchaseSpendAction(edit.txId, input)
        : source === 'direct'
          ? await recordPurchasePaymentAction({ purchaseId, ...input })
          : await spendOnPurchaseAction({
              purchaseId,
              ...input,
              ...(advancing ? { advancedByUserId: who.userId, advancedByEmployeeId: who.employeeId } : {}),
            })
      if (!r.ok) return void setError(r.error)
      toast.success(
        edit
          ? 'Đã sửa khoản chi'
          : source === 'direct'
            ? 'Đã ghi nhận thanh toán'
            : source === 'advance'
              ? 'Đã ghi khoản ứng'
              : 'Đã chi',
      )
      onOpenChange(false)
      onDone()
    })

  return (
    <FormDialog
      title={
        edit
          ? 'Sửa khoản chi'
          : source === 'direct'
            ? 'Ghi nhận thanh toán'
            : source === 'advance'
              ? 'Ghi khoản nhân viên ứng'
              : 'Chi tiền cho món này'
      }
      description={assetLabel}
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
    >
      <div className="space-y-4">
        {!edit && (
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Nguồn thanh toán">
            {(
              [
                ['direct', 'Ngoài quỹ'],
                ['cash', 'Từ Quỹ tiền mặt'],
                ['advance', 'Nhân viên ứng'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={source === v}
                onClick={() => setSource(v)}
                className={cn(
                  'h-8 rounded-lg text-xs font-medium transition-colors',
                  source === v
                    ? 'border border-border/80 bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {advancing && (
          <div className="space-y-1.5">
            <Label htmlFor="spend-advancer">Người ứng</Label>
            <Select value={advancer} onValueChange={(v) => v && setAdvancer(v)} items={staff ?? []}>
              <SelectTrigger id="spend-advancer" className="w-full">
                <SelectValue placeholder={staff ? 'Chọn nhân viên' : 'Đang tải…'} />
              </SelectTrigger>
              <SelectContent>
                {(staff ?? []).map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Loại khoản chi">
          {(
            [
              ['deposit', 'Đặt cọc'],
              ['payment', 'Thanh toán'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={kind === v}
              onClick={() => setKind(v)}
              className={cn(
                'h-9 rounded-lg border text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
                kind === v ? 'border-primary bg-primary/10 text-primary' : 'border-border/80 hover:bg-muted/50',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="spend-amount">Số tiền</Label>
          <MoneyInput id="spend-amount" value={amount} onValueChange={setAmount} placeholder="0" />
          {remaining > 0 && !edit && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => setAmount(String(remaining))}
            >
              Còn thiếu: {formatVND(remaining)}
            </button>
          )}
          {over && (
            <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
              Vượt số còn thiếu {formatVND(value - remaining)}. Vẫn lưu được.
            </p>
          )}
        </div>
        <DateField id="spend-date" label="Ngày chi" value={date} onValueChange={setDate} />
        <div className="space-y-1.5">
          <Label htmlFor="spend-note">Ghi chú</Label>
          <Input id="spend-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="text-xs text-muted-foreground">
          {source === 'direct' && !edit
            ? 'Chỉ ghi nhận thanh toán cho lô mua, không trừ Quỹ tiền mặt công ty.'
            : advancing
              ? `Nhân viên đã trả trước. Khoản này vào mục Hoàn ứng, chưa trừ quỹ · ${facilityName}`
              : `Trừ từ Quỹ tiền mặt · ${facilityName}`}
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending || value <= 0 || (advancing && !advancer)}>
            {edit ? 'Lưu' : source === 'direct' ? 'Ghi thanh toán' : advancing ? 'Ghi khoản ứng' : 'Chi tiền'}
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
