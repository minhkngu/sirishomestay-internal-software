'use client'

import { RowActions, RowDeleteButton, RowMoreMenu, RowPrimaryButton, type RowMenuItem } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { formatTimeVN } from '@/domain/dates'
import { approvePaymentRequestAction, resendPaymentRequestAction } from '../actions'
import type { PaymentRequestItem } from '../server/requests/service'
import { useRequestAction } from './request-dialogs'

export const hasRowActions = ({ allowed, resend }: PaymentRequestItem) =>
  !!resend || allowed.approve || allowed.reject || allowed.pay || allowed.edit || allowed.remove

/** Mỗi dòng một nút việc chính (Duyệt, Đã chi hoặc Sửa, gửi lại); Từ chối, gửi lại, Sửa, Xoá nằm trong ⋯ (chỉ còn Sửa hoặc Xoá thì hiện thành nút). */
export function RequestRowActions({
  request,
  onPay,
  onReturn,
  onEdit,
  onDelete,
}: {
  request: PaymentRequestItem
  onPay: () => void
  onReturn: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { pending, run } = useRequestAction()
  const { allowed, resend, code, id, revision } = request
  // Phiếu bị từ chối thì việc chính là sửa rồi gửi lại.
  const resubmit = request.status === 'returned' && allowed.edit
  const items: RowMenuItem[] = []
  if (resend)
    items.push({
      key: 'resend',
      label: resend.availableAt ? `Gửi lại được từ ${formatTimeVN(resend.availableAt)}` : 'Gửi duyệt lại',
      disabled: pending || !!resend.availableAt,
      onSelect: () => run(() => resendPaymentRequestAction(id), 'Đã gửi duyệt lại', undefined, true),
    })
  if (allowed.edit && !resubmit)
    items.push({ key: 'edit', label: request.status === 'approved' ? 'Sửa, duyệt lại' : 'Sửa', onSelect: onEdit })
  if (allowed.reject) items.push({ key: 'reject', label: 'Từ chối', onSelect: onReturn })
  if (allowed.remove) items.push({ key: 'delete', label: 'Xoá', disabled: pending, onSelect: onDelete })
  return (
    <RowActions className="justify-start">
      {allowed.approve && (
        <RowPrimaryButton
          disabled={pending}
          onClick={() => run(() => approvePaymentRequestAction({ id, revision }), `Đã duyệt ${code}`, undefined, true)}
        >
          Duyệt
        </RowPrimaryButton>
      )}
      {allowed.pay && <RowPrimaryButton onClick={onPay}>Đã chi</RowPrimaryButton>}
      {resubmit && <RowPrimaryButton onClick={onEdit}>Sửa, gửi lại</RowPrimaryButton>}
      {items.length === 1 && items[0].key === 'delete' && (
        <RowDeleteButton label={`Xoá ${code}`} disabled={items[0].disabled} onClick={items[0].onSelect} />
      )}
      {items.length === 1 && items[0].key !== 'delete' && items[0].key !== 'reject' && (
        <Button type="button" size="sm" variant="outline" disabled={items[0].disabled} onClick={items[0].onSelect}>
          {items[0].label}
        </Button>
      )}
      {(items.length > 1 || items.some((i) => i.key === 'reject')) && (
        <RowMoreMenu label={`Thao tác khác ${code}`} items={items} />
      )}
    </RowActions>
  )
}
