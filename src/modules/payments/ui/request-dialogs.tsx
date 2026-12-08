'use client'

// Hộp thoại thao tác trên một phiếu, dùng chung cho danh sách và trang chi tiết.
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { ActionResult } from '@/lib/action-result'
import { getPaymentFormDataAction, payPaymentRequestAction, returnPaymentRequestAction } from '../actions'
import { EXPENSE_METHODS, SOURCE_METHODS, writesExpense, type RequestData } from '../domain/payment-request'
import type { RequestFormData } from '../server/requests/sources'
import { RequestForm, type EditingRequest } from './request-form'

/** Gọi action, báo kết quả rồi làm mới; lỗi giữ lại để hiện ngay trong hộp thoại. */
export function useRequestAction() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const run = (action: () => Promise<ActionResult<unknown>>, done: string, after?: () => void, toastError = false) =>
    start(async () => {
      setError('')
      const result = await action()
      if (!result.ok) {
        setError(result.error)
        if (toastError) toast.error(result.error)
        return
      }
      toast.success(done)
      if (after) after()
      router.refresh()
    })
  return { pending, error, run }
}

type Version = { id: string; revision: number }

function ErrorText({ children }: { children: string }) {
  return children ? (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  ) : null
}

function ReturnForm({ target, onClose }: { target: Version; onClose: () => void }) {
  const { pending, error, run } = useRequestAction()
  const [reason, setReason] = useState('')
  const { id, revision } = target
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="return-reason">Lý do (bắt buộc)</Label>
        <Textarea
          id="return-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Cần người gửi xem lại điều gì?"
        />
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end">
        <Button
          disabled={pending || !reason.trim()}
          onClick={() =>
            run(() => returnPaymentRequestAction({ id, revision, reason }), 'Đã trả lại để xem lại', onClose)
          }
        >
          Từ chối và yêu cầu xem lại
        </Button>
      </div>
    </div>
  )
}

export function ReturnDialog({ target, onClose }: { target: Version | null; onClose: () => void }) {
  return (
    <FormDialog title="Từ chối phiếu" size="sm" open={!!target} onOpenChange={(o) => !o && onClose()}>
      {target && <ReturnForm target={target} onClose={onClose} />}
    </FormDialog>
  )
}

type Payable = Version & { payee: string; amount: number; data: RequestData }

function PayForm({ target, onClose }: { target: Payable; onClose: () => void }) {
  const { pending, error, run } = useRequestAction()
  const [paidOn, setPaidOn] = useState(todayVN())
  const [expenseMethod, setExpenseMethod] = useState('transfer')
  const [sourceMethod, setSourceMethod] = useState('external')
  const [note, setNote] = useState('')
  const needsExpense = target.data.lines.some((l) => writesExpense(l.type))
  const needsSource = target.data.lines.some((l) => !writesExpense(l.type))
  const { id, revision } = target
  return (
    <div className="space-y-4">
      <p className="text-sm">
        {target.payee}: <span className="font-semibold tabular-nums">{formatVND(target.amount)} ₫</span>
      </p>
      <DateField id="paid-on" label="Ngày chi" value={paidOn} onValueChange={setPaidOn} />
      {needsExpense && (
        <div className="space-y-1.5">
          <Label htmlFor="expense-method">Hình thức chi sửa chữa, khoản nhập tay</Label>
          <OptionSelect
            id="expense-method"
            ariaLabel="Hình thức chi sửa chữa, khoản nhập tay"
            value={expenseMethod}
            onValueChange={setExpenseMethod}
            options={EXPENSE_METHODS}
          />
        </div>
      )}
      {needsSource && (
        <div className="space-y-1.5">
          <Label htmlFor="source-method">Nguồn tiền mua hàng, hoàn ứng</Label>
          <OptionSelect
            id="source-method"
            ariaLabel="Nguồn tiền mua hàng, hoàn ứng"
            value={sourceMethod}
            onValueChange={setSourceMethod}
            options={SOURCE_METHODS}
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="pay-note">Ghi chú</Label>
        <Textarea id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <p className="text-xs text-muted-foreground">
        Khoản chi ngày {formatDateVN(paidOn)} được ghi thẳng vào sổ tương ứng và không sửa lại được ở phiếu này.
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end">
        <Button
          disabled={pending}
          onClick={() =>
            run(
              () =>
                payPaymentRequestAction({
                  id,
                  revision,
                  paidOn,
                  expenseMethod: needsExpense ? expenseMethod : undefined,
                  sourceMethod: needsSource ? sourceMethod : undefined,
                  note,
                }),
              'Đã ghi nhận chi',
              onClose,
            )
          }
        >
          Xác nhận đã chi
        </Button>
      </div>
    </div>
  )
}

export function PayDialog({ target, onClose }: { target: Payable | null; onClose: () => void }) {
  return (
    <FormDialog title="Xác nhận đã chi" size="sm" open={!!target} onOpenChange={(o) => !o && onClose()}>
      {target && <PayForm target={target} onClose={onClose} />}
    </FormDialog>
  )
}

/** Sửa phiếu ngay ở danh sách: dữ liệu để chọn chỉ tải khi mở. */
function EditForm({ target, onClose }: { target: EditingRequest; onClose: () => void }) {
  const [options, setOptions] = useState<RequestFormData | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    getPaymentFormDataAction(target.id).then((result) => (result.ok ? setOptions(result.data) : setError(result.error)))
  }, [target.id])
  if (error) return <ErrorText>{error}</ErrorText>
  if (!options) return <p className="py-6 text-center text-sm text-muted-foreground">Đang tải…</p>
  return <RequestForm options={options} editing={target} onDone={onClose} />
}

export function EditDialog({ target, onClose }: { target: EditingRequest | null; onClose: () => void }) {
  return (
    <FormDialog title="Sửa phiếu" open={!!target} onOpenChange={(o) => !o && onClose()}>
      {target && <EditForm target={target} onClose={onClose} />}
    </FormDialog>
  )
}
