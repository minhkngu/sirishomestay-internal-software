'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  ADVANCE_PAY_SOURCE_LABELS,
  ADVANCE_PAY_SOURCES,
  defaultPaySource,
  type AdvancePaySource,
} from '@/domain/advance-payout'
import { todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { ActionResult } from '@/lib/action-result'
import { PhotoPicker, uploadOne } from '@/modules/platform/ui'

/** Server action chi khoản ứng, do tầng trên (approvals) cung cấp vì chi có thể trừ Quỹ kế toán. */
export type PayAdvanceAction = (input: unknown) => Promise<ActionResult<{ sent: number; notifyError: string | null }>>

export type PayableAdvance = {
  id: string
  /** Nội dung để người chi nhận ra khoản, vd. tên nhân viên. */
  name: string
  amount: number
  method: string
  /** Số ảnh biên nhận đã đính trước đó, nếu biết. */
  receiptCount?: number
}

/** Hộp thoại chi một khoản ứng: nguồn tiền, ngày chi, ảnh biên nhận, báo Telegram. */
export function PayAdvanceDialog({
  advance,
  payAction,
  onClose,
}: {
  advance: PayableAdvance
  payAction: PayAdvanceAction
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [source, setSource] = useState<AdvancePaySource>(defaultPaySource(advance.method))
  const [paidOn, setPaidOn] = useState(todayVN())
  const [alsoNotify, setAlsoNotify] = useState(true)
  const [note, setNote] = useState('')
  const [files, setFiles] = useState<File[]>([])

  const submit = () =>
    start(async () => {
      // Ảnh lên trước để tin Telegram gửi ngay sau đó đã có ảnh biên nhận.
      try {
        for (const file of files) await uploadOne(file, 'advance_receipt', advance.id)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Không tải được ảnh biên nhận')
        return
      }
      setFiles([])
      const res = await payAction({ id: advance.id, source, paidOn, alsoNotify, note: note.trim() || undefined })
      if (!res.ok) return void toast.error(res.error)
      if (res.data.notifyError)
        toast.warning(`Đã đánh dấu đã chi, nhưng chưa báo được vào nhóm: ${res.data.notifyError}`)
      else toast.success(alsoNotify ? `Đã chi và báo ${res.data.sent} nhóm Telegram` : 'Đã đánh dấu đã chi')
      router.refresh()
      onClose()
    })

  return (
    <FormDialog title="Xác nhận đã chi khoản ứng" size="sm" open onOpenChange={(open) => !open && onClose()}>
      <div className="space-y-4">
        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-sm">
          <p>{advance.name}</p>
          <p>
            Số tiền: <strong className="tabular-nums">{formatVND(advance.amount)} ₫</strong>
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="advance-pay-source">Nguồn chi</Label>
          <OptionSelect
            id="advance-pay-source"
            ariaLabel="Nguồn chi"
            value={source}
            onValueChange={(v) => setSource(v as AdvancePaySource)}
            options={ADVANCE_PAY_SOURCES.map((value) => ({ value, label: ADVANCE_PAY_SOURCE_LABELS[value] }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="advance-pay-date">Ngày chi</Label>
          <DateField id="advance-pay-date" value={paidOn} onValueChange={setPaidOn} />
        </div>
        {!!advance.receiptCount && (
          <p className="text-sm text-muted-foreground">Khoản này đã có {advance.receiptCount} ảnh biên nhận.</p>
        )}
        <PhotoPicker
          id="advance-paid-receipt"
          label="Ảnh biên nhận"
          files={files}
          onChange={setFiles}
          disabled={pending}
          hint={
            alsoNotify
              ? 'Ảnh biên nhận (cũ và mới) được gửi kèm tin vào nhóm Telegram.'
              : 'Ảnh được lưu vào khoản ứng; không gửi Telegram vì đang tắt báo vào nhóm.'
          }
        />
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox checked={alsoNotify} onCheckedChange={(checked) => setAlsoNotify(checked === true)} />
          Báo vào nhóm Telegram
        </Label>
        {alsoNotify && (
          <div className="space-y-1.5">
            <Label htmlFor="advance-notify-note">Ghi chú (tuỳ chọn)</Label>
            <Textarea
              id="advance-notify-note"
              rows={2}
              placeholder="Ví dụ: Đã chuyển khoản"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="button" disabled={pending || !paidOn} onClick={submit}>
            Xác nhận đã chi
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
