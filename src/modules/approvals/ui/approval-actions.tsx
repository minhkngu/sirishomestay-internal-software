'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ActionHint } from '@/components/action-hint'
import { FormDialog } from '@/components/form-dialog'
import { RowActions } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/use-confirm'
import { APPROVAL_KIND_LABELS, type ApprovalItem } from '@/domain/approvals'
import type { ActionResult } from '@/lib/action-result'
import {
  approveCorrectionAction,
  cancelCorrectionAction,
  rejectCorrectionAction,
} from '@/modules/hr-attendance/actions'
import {
  approveSalaryAdvanceAction,
  cancelSalaryAdvanceRequestAction,
  rejectSalaryAdvanceAction,
} from '@/modules/hr-payroll/actions'
import {
  approvePaymentRequestAction,
  deletePaymentRequestAction,
  returnPaymentRequestAction,
} from '@/modules/payments/actions'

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

/** Đề nghị chi rút là xoá phiếu; sửa chấm công xoá yêu cầu; ứng lương giữ lại với trạng thái đã rút. */
const WITHDRAW = {
  payment: { run: deletePaymentRequestAction, warning: 'Phiếu và chứng từ đính kèm bị xoá.' },
  attendance: { run: cancelCorrectionAction, warning: 'Yêu cầu và ảnh đính kèm bị xoá.' },
  advance: { run: cancelSalaryAdvanceRequestAction, warning: 'Người duyệt không còn thấy yêu cầu này.' },
}

/** Nút nghiệp vụ của một đơn, dùng ở dòng trang Duyệt và đáy popup: Từ chối, Duyệt, Rút đơn, Sửa và gửi lại. */
export function ApprovalActions({
  item,
  onWithdrawn,
}: {
  item: ApprovalItem
  /** Rút xong thì rời popup; không truyền thì tải lại danh sách. */
  onWithdrawn?: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const { ask, dialog: confirmDialog } = useConfirm()
  const name = [APPROVAL_KIND_LABELS[item.kind], item.code, item.title].filter(Boolean).join(' · ')

  const run = (action: () => Promise<ActionResult<unknown>>, done: string, after: () => void = router.refresh) =>
    start(async () => {
      const result = await action()
      if (!result.ok) return void toast.error(result.error)
      toast.success(done)
      setRejecting(false)
      setReason('')
      after()
    })

  const withdraw = () => {
    const { run: cancel, warning } = WITHDRAW[item.kind]
    ask({
      title: 'Rút đơn này?',
      description: `${name}. ${warning}`,
      confirmLabel: 'Rút đơn',
      onConfirm: () => run(() => cancel(item.id), 'Đã rút đơn', onWithdrawn),
    })
  }

  return (
    // Khung thao tác chuẩn của dòng: trên điện thoại nút nằm trong thẻ, không bị ghim đè lên góc.
    <RowActions share={false} className="flex-nowrap gap-2">
      {item.canWithdraw && (
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={withdraw}>
          Rút đơn
        </Button>
      )}
      {item.action === 'resubmit' && (
        // Mở phiếu trước để đọc lý do từ chối, sửa ngay tại đó.
        <Button
          size="sm"
          variant="outline"
          title={`Bị từ chối: ${item.reason}`}
          nativeButton={false}
          render={<Link prefetch={false} href={item.href} scroll={false} />}
        >
          Sửa, gửi lại
        </Button>
      )}
      {item.action === 'approve' && (
        <>
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setRejecting(true)}>
            Từ chối
          </Button>
          <Button type="button" size="sm" disabled={pending} onClick={() => run(() => decide(item, null), 'Đã duyệt')}>
            Duyệt
          </Button>
        </>
      )}
      <ActionHint reason={item.blockedReason} />

      {rejecting && (
        <FormDialog title="Từ chối đơn" size="sm" open onOpenChange={setRejecting}>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{name}</p>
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
                onClick={() => run(() => decide(item, reason.trim()), 'Đã từ chối')}
              >
                Từ chối
              </Button>
            </div>
          </div>
        </FormDialog>
      )}
      {confirmDialog}
    </RowActions>
  )
}
