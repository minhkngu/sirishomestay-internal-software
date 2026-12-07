'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { RowDeleteButton, RowEditLink, RowPrimaryButton, RowUndoButton } from '@/components/row-actions'
import { CollectPaymentDialog } from './collect-payment-dialog'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { approveInvoiceAction, deleteInvoiceAction, unapproveInvoiceAction } from '../../server/invoices/actions'

/** Thao tác nhanh trên dòng hoá đơn. Nháp: Duyệt, Sửa, Xoá. Đã duyệt: chỉ Bỏ duyệt (khi chưa có khoản thu), muốn sửa phải bỏ duyệt trước. */
export function InvoiceRowActions({
  id,
  code,
  draft,
  canDelete,
  unapproveBlock,
  collect,
}: {
  id: string
  code: string
  draft: boolean
  /** Có quyền Xoá hoá đơn ở cơ sở này không (ẩn nút xoá khi false). */
  canDelete: boolean
  /** Lý do không bỏ duyệt được (null = bỏ duyệt được). */ unapproveBlock: string | null
  collect: { leaseId: string; roomCode: string; tenantName: string; debt: number; refundInvoiceId?: string } | null
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [collecting, setCollecting] = useState(false)
  const [confirm, setConfirm] = useState<'delete' | null>(null)
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) toast.error(r.error)
      else {
        toast.success(ok)
        router.refresh()
      }
    })
  // Hộp xác nhận của app thay window.confirm (app desktop có thể chặn hộp thoại gốc nên bấm không thấy phản hồi)
  const dialog = (
    <ConfirmDialog
      open={confirm !== null}
      onOpenChange={(o) => {
        if (!o) setConfirm(null)
      }}
      title={`Xoá hoá đơn ${code}?`}
      description="Không thể hoàn tác."
      confirmLabel="Xoá"
      destructive
      onConfirm={() => run(() => deleteInvoiceAction(id), 'Đã xoá hoá đơn')}
    />
  )
  if (!draft) {
    return (
      <div className="flex items-center justify-start gap-1">
        {collect && (
          <>
            <RowPrimaryButton
              title={collect.refundInvoiceId ? 'Hoàn tiền cho khách' : 'Thu tiền'}
              onClick={() => setCollecting(true)}
            >
              {collect.refundInvoiceId ? 'Hoàn tiền' : 'Thu tiền'}
            </RowPrimaryButton>
            {collecting && <CollectPaymentDialog open onOpenChange={setCollecting} {...collect} />}
          </>
        )}
        <RowUndoButton
          label={`Bỏ duyệt ${code}`}
          tooltip={unapproveBlock ?? 'Bỏ duyệt'}
          disabled={pending || unapproveBlock !== null}
          onClick={() => run(() => unapproveInvoiceAction(id), 'Đã bỏ duyệt, hoá đơn về nháp')}
        />
        {dialog}
      </div>
    )
  }
  return (
    <div className="flex items-center justify-start gap-1">
      <RowPrimaryButton disabled={pending} onClick={() => run(() => approveInvoiceAction(id, {}), 'Đã duyệt hoá đơn')}>
        Duyệt
      </RowPrimaryButton>
      <RowEditLink label={`Sửa ${code}`} href={`/invoices/${id}`} />
      {canDelete && <RowDeleteButton label={`Xoá ${code}`} disabled={pending} onClick={() => setConfirm('delete')} />}
      {dialog}
    </div>
  )
}
