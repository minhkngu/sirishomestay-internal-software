'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Textarea } from '@/components/ui/textarea'
import { todayVN } from '@/domain/dates'
import { PAYMENT_METHOD_LABELS } from '@/domain/payment-labels'
import { requestSalaryAdvanceAction } from '../actions'

const METHOD_OPTIONS = (['cash', 'transfer'] as const).map((value) => ({ value, label: PAYMENT_METHOD_LABELS[value] }))

/**
 * Nhân viên gửi yêu cầu ứng lương của mình: số tiền, hình thức nhận, ngày cần và lý do.
 * Nút mở nằm ngay trong component để trang chỉ cần đặt một chỗ.
 */
export function AdvanceRequestDialog({ disabled = false }: { disabled?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('transfer')
  const [paidOn, setPaidOn] = useState(todayVN())
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})

  const submit = () =>
    start(async () => {
      setError(null)
      setFields({})
      const result = await requestSalaryAdvanceAction({ amount, method, paidOn, reason })
      if (!result.ok) {
        setError(result.error)
        setFields(result.fieldErrors ?? {})
        return
      }
      toast.success('Đã gửi yêu cầu ứng lương, chờ duyệt')
      setOpen(false)
      setAmount('')
      setReason('')
      router.refresh()
    })

  return (
    <>
      <Button type="button" data-add disabled={disabled} onClick={() => setOpen(true)}>
        Gửi yêu cầu ứng lương
      </Button>
      <FormDialog title="Yêu cầu ứng lương" size="sm" open={open} onOpenChange={setOpen}>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="advance-request-amount">Số tiền</Label>
            <MoneyInput id="advance-request-amount" value={amount} onValueChange={setAmount} />
            {fields.amount && <p className="text-sm text-destructive">{fields.amount}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="advance-request-method">Hình thức nhận</Label>
            <OptionSelect
              id="advance-request-method"
              ariaLabel="Hình thức nhận"
              value={method}
              onValueChange={setMethod}
              options={METHOD_OPTIONS}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="advance-request-day">Ngày cần</Label>
            <DateField id="advance-request-day" value={paidOn} onValueChange={setPaidOn} />
            {fields.paidOn && <p className="text-sm text-destructive">{fields.paidOn}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="advance-request-reason">Lý do</Label>
            <Textarea
              id="advance-request-reason"
              rows={3}
              maxLength={500}
              placeholder="Ví dụ: Việc gia đình"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            {fields.reason && <p className="text-sm text-destructive">{fields.reason}</p>}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Huỷ
            </Button>
            <Button type="button" disabled={pending || !amount || !reason.trim()} onClick={submit}>
              Gửi yêu cầu
            </Button>
          </div>
        </div>
      </FormDialog>
    </>
  )
}
