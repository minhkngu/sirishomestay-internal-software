'use client'

// Hộp thoại thao tác trên một phiếu, dùng chung cho danh sách và trang chi tiết.
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatDateVN, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { ActionResult } from '@/lib/action-result'
import { PhotoPicker, uploadOne } from '@/modules/platform/ui'
import {
  deletePaymentRequestAction,
  getCashBalanceAction,
  getPaidCashAction,
  getPaymentFormDataAction,
  payPaymentRequestAction,
  returnPaymentRequestAction,
} from '../actions'
import {
  PAID_RECEIPT_KIND,
  PAY_METHODS,
  isLump,
  payableAmounts,
  requestTotal,
  splitsSurcharge,
  type RequestData,
} from '../domain/payment-request'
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
  const [method, setMethod] = useState('transfer')
  const [perLine, setPerLine] = useState(false)
  const [lineMethods, setLineMethods] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [receipts, setReceipts] = useState<File[]>([])
  const lump = isLump(target.data)
  const canSplit = !lump && target.data.lines.length >= 2
  const methodOf = (index: number) => (perLine ? (lineMethods[index] ?? method) : method)
  const { id, revision } = target
  // Số dư sổ tiền mặt của tài chính: chỉ tải khi có khoản chi bằng tiền mặt.
  const [balance, setBalance] = useState<number | null>(null)
  // Phiếu chỉ có tổng: các khoản không mang tiền, số cần chi là tổng.
  const cashNeeded = lump
    ? method === 'cash'
      ? requestTotal(target.data)
      : 0
    : payableAmounts(target.data).reduce((sum, amount, index) => sum + (methodOf(index) === 'cash' ? amount : 0), 0) +
      // Phần cộng thêm ghi dòng riêng theo hình thức của khoản đầu.
      (!splitsSurcharge(target.data) && methodOf(0) === 'cash' ? (target.data.surcharge ?? 0) : 0)
  const usesCash = cashNeeded > 0
  useEffect(() => {
    if (!usesCash || balance !== null) return
    let live = true
    void getCashBalanceAction().then((r) => live && r.ok && setBalance(r.data))
    return () => {
      live = false
    }
  }, [usesCash, balance])
  const short = balance !== null && cashNeeded > balance
  return (
    <div className="space-y-4">
      <p className="text-sm">
        {target.payee}: <span className="font-semibold tabular-nums">{formatVND(target.amount)} ₫</span>
      </p>
      <DateField id="paid-on" label="Ngày chi" value={paidOn} onValueChange={setPaidOn} />
      {!perLine && (
        <div className="space-y-1.5">
          <Label htmlFor="pay-method">Hình thức thực chi</Label>
          <OptionSelect
            id="pay-method"
            ariaLabel="Hình thức thực chi"
            value={method}
            onValueChange={setMethod}
            options={PAY_METHODS}
          />
        </div>
      )}
      {canSplit && (
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox checked={perLine} onCheckedChange={(checked) => setPerLine(checked === true)} />
          Chi khác hình thức theo từng dòng
        </Label>
      )}
      {perLine && (
        <ul className="space-y-2">
          {target.data.lines.map((l, index) => (
            <li key={index} className="space-y-1.5 rounded-xl border border-border/70 p-3">
              <p className="flex justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{l.title}</span>
                <span className="shrink-0 font-medium tabular-nums">{formatVND(l.amount)} ₫</span>
              </p>
              <OptionSelect
                ariaLabel={`Hình thức thực chi: ${l.title}`}
                value={methodOf(index)}
                onValueChange={(value) =>
                  setLineMethods(target.data.lines.map((_, at) => (at === index ? value : methodOf(at))))
                }
                options={PAY_METHODS}
              />
            </li>
          ))}
        </ul>
      )}
      {usesCash && balance !== null && (
        <div
          role={short ? 'alert' : 'status'}
          className={`rounded-lg border px-3 py-2 text-sm ${
            short ? 'border-destructive/25 bg-destructive/5 text-destructive' : 'border-border bg-muted/40'
          }`}
        >
          <p>
            Quỹ kế toán hiện có: <span className="font-semibold tabular-nums">{formatVND(balance)} ₫</span>
          </p>
          <p className={short ? '' : 'text-muted-foreground'}>
            {short
              ? `Thiếu ${formatVND(cashNeeded - balance)} ₫ để chi ${formatVND(cashNeeded)} ₫ tiền mặt. Hãy nạp thêm ở Quỹ kế toán.`
              : `Sau khi chi còn ${formatVND(balance - cashNeeded)} ₫.`}
          </p>
        </div>
      )}
      <PhotoPicker
        id="pay-receipt"
        label="Ảnh biên nhận"
        files={receipts}
        onChange={setReceipts}
        disabled={pending}
        hint="Ảnh biên nhận, chuyển khoản được gửi kèm tin Telegram “Đã chi” và lưu trong phần Chứng từ của phiếu."
      />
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
          disabled={pending || short}
          onClick={() =>
            run(
              async () => {
                // Ảnh lên trước khi chi để tin Telegram "Đã chi" (gửi ngay sau khi chi) có ảnh đi kèm.
                try {
                  for (const file of receipts)
                    await uploadOne(file, 'payment_request', id, undefined, { kind: PAID_RECEIPT_KIND })
                } catch (error) {
                  return { ok: false, error: error instanceof Error ? error.message : 'Không tải được ảnh biên nhận' }
                }
                return payPaymentRequestAction({
                  id,
                  revision,
                  paidOn,
                  note,
                  ...(perLine ? { lineMethods: target.data.lines.map((_, at) => methodOf(at)) } : { method }),
                })
              },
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

type Deletable = { id: string; code: string; amount: number }

function DeletePaidForm({ target, onClose, onDone }: { target: Deletable; onClose: () => void; onDone?: () => void }) {
  const { pending, error, run } = useRequestAction()
  const [cash, setCash] = useState(0)
  const [refund, setRefund] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    void getPaidCashAction(target.id).then((r) => live && setCash(r.ok ? r.data : 0))
    return () => {
      live = false
    }
  }, [target.id])
  const choice = (value: boolean, title: string, detail: string) => (
    <button
      type="button"
      aria-pressed={refund === value}
      onClick={() => setRefund(value)}
      className={`w-full rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
        refund === value ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/60'
      }`}
    >
      <span className="block font-medium">{title}</span>
      <span className="block text-muted-foreground">{detail}</span>
    </button>
  )
  const cashNote = (text: string) => (cash > 0 ? ` ${text.replace('{cash}', `${formatVND(cash)} ₫`)}` : '')
  return (
    <div className="space-y-4">
      <p className="text-sm">
        {target.code}, {formatVND(target.amount)} ₫ đã chi. Chứng từ đính kèm cũng bị xoá. Khoản tiền đã chi xử lý thế
        nào?
      </p>
      <div className="space-y-2">
        {choice(
          true,
          'Hoàn',
          `Gỡ các khoản phiếu đã ghi vào Thu chi, lô mua hàng và hoàn ứng.${cashNote('Cộng lại {cash} vào sổ Tiền mặt.')}`,
        )}
        {choice(
          false,
          'Giữ nguyên',
          `Chỉ xoá phiếu, các khoản đã ghi vẫn còn.${cashNote('Dòng chi {cash} trong sổ Tiền mặt được giữ, đánh dấu phiếu đã xoá.')}`,
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end">
        <Button
          variant="destructive"
          disabled={pending || refund === null}
          onClick={() =>
            run(
              () => deletePaymentRequestAction(target.id, refund ?? true),
              'Đã xoá phiếu',
              () => {
                onClose()
                onDone?.()
              },
              true,
            )
          }
        >
          Xoá phiếu
        </Button>
      </div>
    </div>
  )
}

/** Xoá phiếu đã chi: hỏi khoản tiền đã chi xử lý thế nào (hoàn hay giữ nguyên) rồi mới xoá. */
export function DeletePaidDialog({
  target,
  onClose,
  onDone,
}: {
  target: Deletable | null
  onClose: () => void
  onDone?: () => void
}) {
  return (
    <FormDialog title="Xoá phiếu đã chi" size="sm" open={!!target} onOpenChange={(o) => !o && onClose()}>
      {target && <DeletePaidForm target={target} onClose={onClose} onDone={onDone} />}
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
