'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { ApprovalItem } from '@/domain/approvals'
import type { ActionResult } from '@/lib/action-result'
import { approveCorrectionAction, rejectCorrectionAction } from '@/modules/hr-attendance/actions'
import { approveSalaryAdvanceAction, rejectSalaryAdvanceAction } from '@/modules/hr-payroll/actions'
import { approvePaymentRequestAction, returnPaymentRequestAction } from '@/modules/payments/actions'

/** Duyệt hoặc từ chối đơn theo loại. Đề nghị chi gửi kèm số phiên bản để duyệt đúng bản đang xem. */
function decide(item: ApprovalItem, reason: string | null): Promise<ActionResult<unknown>> {
  if (item.kind === 'payment') {
    const version = { id: item.id, revision: item.revision ?? 0 }
    return reason === null ? approvePaymentRequestAction(version) : returnPaymentRequestAction({ ...version, reason })
  }
  if (item.kind === 'attendance') {
    return reason === null ? approveCorrectionAction(item.id) : rejectCorrectionAction({ id: item.id, reason })
  }
  return reason === null ? approveSalaryAdvanceAction(item.id) : rejectSalaryAdvanceAction({ id: item.id, reason })
}

/**
 * Nút ở cuối dòng trang Duyệt: đơn chờ duyệt có Duyệt và Từ chối (lý do bắt buộc) ngay tại dòng,
 * đơn chờ chi mở màn gốc để chi, các đơn còn lại chỉ có liên kết Mở.
 */
export function ApprovalActions({ item }: { item: ApprovalItem }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')

  if (item.action !== 'approve')
    return (
      // Chi tiền chỉ làm ở trang của đơn (Đề nghị chi, Ứng lương); nút này chỉ mở trang đó.
      <Link href={item.href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        {item.action === 'pay' ? 'Mở để chi' : 'Mở'}
      </Link>
    )

  const run = (rejectReason: string | null, done: string) =>
    start(async () => {
      const result = await decide(item, rejectReason)
      if (!result.ok) return void toast.error(result.error)
      toast.success(done)
      setRejecting(false)
      setReason('')
      router.refresh()
    })

  return (
    <div className="flex flex-nowrap items-center justify-start gap-2">
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setRejecting(true)}>
        Từ chối
      </Button>
      <Button type="button" size="sm" disabled={pending} onClick={() => run(null, 'Đã duyệt')}>
        Duyệt
      </Button>
      <FormDialog title="Từ chối đơn" size="sm" open={rejecting} onOpenChange={setRejecting}>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{[item.code, item.title].filter(Boolean).join(' · ')}</p>
          <Textarea
            aria-label="Lý do từ chối"
            placeholder="Lý do từ chối"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              variant="destructive"
              disabled={pending || !reason.trim()}
              onClick={() => run(reason.trim(), 'Đã từ chối')}
            >
              Từ chối
            </Button>
          </div>
        </div>
      </FormDialog>
    </div>
  )
}
